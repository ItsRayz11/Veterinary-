"""Automation tasks. Each is idempotent, bounded and logged as a JobRun. Only `newsroom` publishes,
and only what docs/NEWSROOM.md allows without a person."""

import hashlib
import html
import re
import time
from datetime import timedelta

from defusedxml import ElementTree
from django.contrib.auth import get_user_model
from django.db.models import F
from django.utils import timezone

from apps.opportunities.models import Job, Scholarship
from apps.sources.models import Source

from . import safe_http
from .datasources import check_data_sources
from .models import Feed, FeedKind, JobRun, RunStatus, SourceHealth
from .policy import looks_suspicious

# Vercel stops a function after 30 s (api/vercel.json). Each probe is capped at PROBE_TIMEOUT and
# the loop stops starting new probes after LINK_CHECK_BUDGET seconds, so a run finishes in time;
# the rest waits for the next run (never-checked first, then least recently checked).
LINK_CHECK_LIMIT = 25
LINK_CHECK_BUDGET = 12
PROBE_TIMEOUT = 5
PROBE_DEADLINE = 8  # all requests for ONE source (robots, HEAD, GET, redirects) together
STALE_RUN_MINUTES = 60  # longer than the newsroom, the longest task
FEED_MAX_ITEMS = 30
FEED_DEADLINE = 10  # robots.txt + the feed itself, redirects included, per feed
MAX_URL = 1000  # matches Listing.apply_url
BOT_USERNAME = "feed-bot"


def _tag(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text or ""))).strip()


def bot_user():
    User = get_user_model()
    user, created = User.objects.get_or_create(
        username=BOT_USERNAME, defaults={"role": "registered"}
    )
    # Even if someone registered this name before it was reserved, the account is neutralised:
    # no usable password, so it cannot sign in and post as the bot.
    if created or user.has_usable_password():
        user.set_unusable_password()
        user.save(update_fields=["password"])
    return user


# ---------- link health ----------


def _probe(url: str, robots_cache: dict) -> tuple[int | None, str]:
    deadline = time.monotonic() + PROBE_DEADLINE
    if not safe_http.allowed_by_robots(
        url, timeout=PROBE_TIMEOUT, cache=robots_cache, deadline=deadline
    ):
        return None, "skipped: robots.txt does not allow automated access"
    status, _, _ = safe_http.fetch(url, method="HEAD", timeout=PROBE_TIMEOUT, deadline=deadline)
    if status in (403, 405, 501):  # some servers refuse HEAD
        try:
            status, _, _ = safe_http.fetch(
                url, method="GET", max_bytes=2_000_000, timeout=PROBE_TIMEOUT, deadline=deadline
            )
        except safe_http.FetchError as exc:
            if "larger than" not in str(exc):
                raise
            status = 200
    return status, ""


def check_source_links(
    limit: int = LINK_CHECK_LIMIT, budget_seconds: float = LINK_CHECK_BUDGET, clock=time.monotonic
) -> dict:
    """Check never-checked, then least recently checked, Source URLs; record each result.

    Stops starting new probes once `budget_seconds` have passed (see LINK_CHECK_BUDGET).
    """
    qs = (
        Source.objects.exclude(url="")
        .select_related("health")
        # NULLs first explicitly: PostgreSQL sorts them last, SQLite first.
        .order_by(F("health__checked_at").asc(nulls_first=True), "pk")
    )
    started = clock()
    robots_cache: dict = {}
    ok = failed = skipped = 0
    stopped_early = False
    for source in qs[:limit]:
        if clock() - started > budget_seconds:
            stopped_early = True
            break
        code, error = None, ""
        try:
            code, error = _probe(source.url, robots_cache)
        except safe_http.FetchError as exc:
            error = str(exc)
        except Exception as exc:  # noqa: BLE001 - one bad source must never abort the batch
            error = f"Unexpected error: {type(exc).__name__}"
        health, _ = SourceHealth.objects.get_or_create(
            source=source, defaults={"checked_at": timezone.now(), "ok": True}
        )
        if error.startswith("skipped"):
            skipped += 1
            health.ok, health.consecutive_failures = True, 0
        else:
            good = code is not None and 200 <= code < 400
            health.ok = good
            health.consecutive_failures = 0 if good else health.consecutive_failures + 1
            ok, failed = ok + good, failed + (not good)
            if not good and not error:
                error = f"HTTP {code}"
        health.status_code, health.error = code, error[:200]
        health.checked_at = timezone.now()
        health.save()
    return {
        "checked": ok + failed + skipped,
        "ok": ok,
        "failed": failed,
        "skipped": skipped,
        "stopped_early": stopped_early,
    }


# ---------- feeds ----------


def parse_feed(body: bytes) -> list[dict]:
    """RSS 2.0 or Atom to [{title, link, summary}] with tags stripped. Unsafe XML is rejected."""
    try:
        root = ElementTree.fromstring(body)
    except Exception as exc:
        raise safe_http.FetchError("The feed is not valid, safe XML.") from exc
    items = []
    for node in root.iter():
        name = node.tag.rsplit("}", 1)[-1]
        if name not in ("item", "entry"):
            continue
        fields = {}
        for child in node:
            cname = child.tag.rsplit("}", 1)[-1]
            if cname == "link":
                # Atom entries carry several links; only the page itself (rel absent or
                # "alternate") is the posting. RSS <link> has no rel and is plain text.
                if child.get("rel") in (None, "alternate") and "link" not in fields:
                    fields["link"] = (child.get("href") or child.text or "").strip()
            elif cname in ("title", "description", "summary") and cname not in fields:
                fields[cname] = _tag(child.text or "")
        title, link = fields.get("title", ""), fields.get("link", "")
        if title and link.lower().startswith(("http://", "https://")) and len(link) <= MAX_URL:
            items.append(
                {
                    "title": title[:200],
                    "link": link,
                    "summary": fields.get("description") or fields.get("summary", ""),
                }
            )
    return items[:FEED_MAX_ITEMS]


def run_feed(feed: Feed) -> dict:
    """Fetch one enabled feed and create PENDING listings for items not seen before."""
    result = {"created": 0, "duplicates": 0, "suspicious": 0, "skipped": ""}

    def finish(msg: str):
        feed.last_run_at, feed.last_result = timezone.now(), msg[:300]
        feed.save(
            update_fields=[
                "enabled",
                "last_run_at",
                "last_result",
                "last_checksum",
                "robots_confirmed_at",
                "updated_at",
            ]
        )
        return result

    if not feed.enabled:
        result["skipped"] = "feed is disabled"
        return result
    try:
        feed.full_clean(exclude=["url"])
    except Exception as exc:
        result["skipped"] = "; ".join(getattr(exc, "messages", [str(exc)]))
        return finish(result["skipped"])
    deadline = time.monotonic() + FEED_DEADLINE
    if not safe_http.allowed_by_robots(feed.url, deadline=deadline):
        feed.enabled, feed.robots_confirmed_at = False, None
        result["skipped"] = "robots.txt does not allow automated access; feed disabled"
        return finish(result["skipped"])
    feed.robots_confirmed_at = timezone.now()
    try:
        status, body, _ = safe_http.fetch(feed.url, deadline=deadline)
        if status != 200:
            raise safe_http.FetchError(f"HTTP {status}")
        checksum = hashlib.sha256(body).hexdigest()
        if checksum == feed.last_checksum:
            result["skipped"] = "feed unchanged"
            return finish("unchanged")
        items = parse_feed(body)
    except safe_http.FetchError as exc:
        result["skipped"] = str(exc)
        return finish(f"failed: {exc}")
    model = Job if feed.kind == FeedKind.JOBS else Scholarship
    extra = (
        {"job_type": feed.default_job_type}
        if feed.kind == FeedKind.JOBS
        else {"level": feed.default_level, "funding": "unknown"}
    )
    bot = bot_user()
    for item in items:
        if model.objects.filter(apply_url=item["link"]).exists():
            result["duplicates"] += 1
            continue
        if looks_suspicious(f"{item['title']} {item['summary']}"):
            result["suspicious"] += 1  # payment-demand postings are never created, but counted
            continue
        model.objects.create(
            title=item["title"],
            organization=feed.organization,
            country=feed.default_country,
            description=(item["summary"] or item["title"])[:3000],
            apply_url=item["link"],
            submitted_by=bot,
            **extra,
        )
        result["created"] += 1
    feed.last_checksum = checksum
    return finish(
        f"created {result['created']}, duplicates {result['duplicates']}, "
        f"suspicious skipped {result['suspicious']}"
    )


def run_all_feeds(budget_seconds: float = LINK_CHECK_BUDGET, clock=time.monotonic) -> dict:
    """Run enabled feeds, least recently run first, stopping before the platform time limit."""
    started = clock()
    total = {"feeds": 0, "created": 0, "stopped_early": False}
    feeds = Feed.objects.filter(enabled=True).order_by(F("last_run_at").asc(nulls_first=True), "pk")
    for feed in feeds:
        if clock() - started > budget_seconds:
            total["stopped_early"] = True  # the rest run first next time
            break
        total["feeds"] += 1
        try:
            total["created"] += run_feed(feed)["created"]
        except Exception as exc:  # noqa: BLE001 - a broken feed must not starve the others
            feed.last_run_at = timezone.now()  # so it stops sorting first on every later run
            feed.last_result = f"failed: unexpected {type(exc).__name__}"[:300]
            feed.save(update_fields=["last_run_at", "last_result", "updated_at"])
    return total


# ---------- runner ----------


def review_pipeline() -> dict:
    """Link sources, find/store images and assess records waiting for review (pipeline.py)."""
    from .pipeline import run_review_pipeline

    return run_review_pipeline()


def universities_sync() -> dict:
    """Import veterinary schools for the countries synced longest ago, as many as fit the time
    budget (unreviewed records only)."""
    from apps.universities.sync import sync_countries

    return sync_countries()


def staff_digest() -> dict:
    """Close stale browser errors and push one digest of what needs a person (attention.py)."""
    from .attention import staff_digest as run

    return run()


def autopilot() -> dict:
    """Publish imported factual records that pass every check (autopilot.py)."""
    from .autopilot import run

    return run()


def reminders() -> dict:
    """Notify users whose own reminders are due (apps/casebook)."""
    from apps.casebook.views import send_reminders

    return send_reminders()


def exchange_rates() -> dict:
    """Refresh the daily rates behind the indicative price conversions (apps/pricing/rates.py)."""
    from apps.pricing.rates import refresh

    return refresh()


def shop_prices() -> dict:
    """Read the price lists of switched-on shops, weekly each (apps/pricing/shops.py)."""
    from apps.pricing.shops import run

    return run()


def newsroom() -> dict:
    """Read the registered websites; write, check and publish low-risk items (apps/newsroom)."""
    from apps.newsroom.pipeline import run

    return run()


TASKS = {
    "link-check": check_source_links,
    "feeds": run_all_feeds,
    "data-sources": check_data_sources,
    "universities-sync": universities_sync,
    "review-pipeline": review_pipeline,
    "autopilot": autopilot,
    "reminders": reminders,
    "staff-digest": staff_digest,
    "exchange-rates": exchange_rates,
    "shop-prices": shop_prices,
    "newsroom": newsroom,
}
# Too long for a web request; these run in GitHub Actions only.
OFFLINE_TASKS = frozenset({"newsroom", "shop-prices"})


def run_task(name: str) -> JobRun:
    """Run a named task and record the outcome. Unknown names raise KeyError."""
    fn = TASKS[name]
    # A run killed by the platform (time limit, deploy) never finishes; close it so the audit
    # trail does not show it as running forever.
    JobRun.objects.filter(
        task=name,
        status=RunStatus.RUNNING,
        created_at__lt=timezone.now() - timedelta(minutes=STALE_RUN_MINUTES),
    ).update(status=RunStatus.FAILED, error="Interrupted (no completion recorded)")
    run = JobRun.objects.create(task=name)
    try:
        run.summary = fn()
        run.status = RunStatus.OK
    except Exception as exc:  # noqa: BLE001 - recorded, never raised into the scheduler
        run.status, run.error = RunStatus.FAILED, f"{type(exc).__name__}: {exc}"[:300]
    run.finished_at = timezone.now()
    run.save()
    return run
