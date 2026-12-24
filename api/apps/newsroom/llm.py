"""The only place the newsroom talks to Claude: hard budget, structured answers, a cost ledger."""

import time
from decimal import Decimal

from django.conf import settings
from django.db.models import Sum
from django.utils import timezone
from pydantic import BaseModel, ValidationError

from .models import ClaudeModel, NewsCall, NewsItem, NewsroomSettings

# USD per million tokens (input, output), Anthropic list prices checked 2026-12-10. Check
# https://platform.claude.com/docs/en/about-claude/pricing when changing models; the Console bill
# is the authority.
PRICES = {
    ClaudeModel.OPUS: (Decimal("4"), Decimal("20")),
    ClaudeModel.SONNET: (Decimal("2"), Decimal("10")),
    ClaudeModel.HAIKU: (Decimal("0.10"), Decimal("0.50")),
}
MILLION = Decimal(1_000_000)


class BudgetReached(Exception):
    """This month's budget cannot cover another call. Stops the run, not an error."""


class NotConfigured(Exception):
    """No working API key: stops the run."""


class TimeUp(Exception):
    """The run is close to its time limit: no new call is started."""


class CallFailed(Exception):
    """One call failed; the item is tried again later. The message is safe to show staff."""


def cost(model: str, input_tokens: int, output_tokens: int) -> Decimal:
    inp, out = PRICES[ClaudeModel(model)]
    return ((inp * input_tokens + out * output_tokens) / MILLION).quantize(Decimal("0.00001"))


def month_spend() -> Decimal:
    start = timezone.now().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return NewsCall.objects.filter(at__gte=start).aggregate(t=Sum("cost_usd"))["t"] or Decimal("0")


def key_present() -> bool:
    return bool(getattr(settings, "ANTHROPIC_API_KEY", ""))


class Claude:
    """`ask` returns a validated instance of `schema`, or raises one of the errors above."""

    def __init__(self, conf: NewsroomSettings, client=None, stop_at: float | None = None):
        self.conf, self.stop_at = conf, stop_at  # stop_at is a time.monotonic() value
        if client is None:
            if not key_present():
                raise NotConfigured("ANTHROPIC_API_KEY is not set where the job runs.")
            import anthropic

            client = anthropic.Anthropic(
                api_key=settings.ANTHROPIC_API_KEY, timeout=180.0, max_retries=0
            )
        self.client = client

    def _send(self, **kw):
        """Retry only answers that say nothing was done (busy or unreachable), never a timeout."""
        import anthropic

        for pause in (3, 15, None):
            try:
                return self.client.messages.create(**kw)
            except anthropic.APITimeoutError:
                raise
            except (anthropic.APIConnectionError, anthropic.APIStatusError) as exc:
                busy = getattr(exc, "status_code", 503) in (429, 500, 502, 503, 529)
                if pause is None or not busy:
                    raise
                time.sleep(pause)

    def ask[T: BaseModel](
        self, item: NewsItem, stage: str, model: str, system: str, user: str, schema: type[T],
        *, effort: str = "medium", max_tokens: int = 12_000,
    ) -> T:  # fmt: skip
        import anthropic

        if self.stop_at is not None and time.monotonic() > self.stop_at:
            raise TimeUp("Out of time: the rest continues in the next run.")
        # Reserve the worst case (3 bytes per token is pessimistic for English and covers Urdu), so
        # one call can never carry the month past the budget.
        worst = cost(model, len((system + user).encode()) // 3 + 2_000, max_tokens)
        if month_spend() + worst > self.conf.monthly_budget_usd:
            raise BudgetReached(f"Monthly budget of ${self.conf.monthly_budget_usd} is used up.")
        started = time.monotonic()
        response, error, result, lost = None, "", None, Decimal("0")
        try:
            # create(), not parse(): parse() raises on cut-off JSON before the token counts can be
            # read, and a failed call is billed and must still reach the ledger.
            response = self._send(
                model=model, max_tokens=max_tokens, system=system,
                messages=[{"role": "user", "content": user}],
                output_config={
                    "effort": effort,
                    "format": {
                        "type": "json_schema", "schema": anthropic.transform_schema(schema)
                    },
                },
            )  # fmt: skip
            if response.stop_reason != "end_turn":
                error = f"No usable answer ({response.stop_reason})"
            else:
                text = [b.text for b in response.content if b.type == "text"]
                result = schema.model_validate_json(text[-1] if text else "")
        except (anthropic.AuthenticationError, anthropic.PermissionDeniedError) as exc:
            error = "The API key was refused."
            raise NotConfigured(error) from exc
        except anthropic.APITimeoutError:
            # The answer may still have been produced and billed: count it as the full price.
            error, lost = "Claude took too long to answer.", worst
        except anthropic.RateLimitError:
            error = "Claude is rate limited; will try again."
        except anthropic.APIStatusError as exc:
            error = f"Claude returned HTTP {exc.status_code}."
        except anthropic.APIConnectionError:
            error = "Claude could not be reached."
        except ValidationError:
            error = "The answer did not match the expected form."
        finally:
            usage = getattr(response, "usage", None)
            tokens_in = getattr(usage, "input_tokens", 0) or 0
            tokens_out = getattr(usage, "output_tokens", 0) or 0
            NewsCall.objects.create(
                item=item, stage=stage, model=model, input_tokens=tokens_in,
                output_tokens=tokens_out, cost_usd=lost or cost(model, tokens_in, tokens_out),
                ms=int((time.monotonic() - started) * 1000), ok=result is not None,
                error=error[:200],
            )  # fmt: skip
        if result is None:
            raise CallFailed(error)
        return result
