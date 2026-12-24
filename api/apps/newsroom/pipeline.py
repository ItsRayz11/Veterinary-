"""One daily run: watch, read, sort, write, check, publish, then re-check what is already live."""

import time
from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db.models import F
from django.utils import timezone

from apps.automation import safe_http

from . import agents, checks, llm, publish, watch
from .models import ItemKind, ItemStatus, NewsItem, NewsroomSettings
from .watch import finish, log

MAX_ATTEMPTS = 3
STALE_DAYS = 14  # a page that waited this long for a slot is no longer news
STORY_WINDOW = timedelta(days=21)
MIN_SOURCE_TEXT = 400
RECHECK_LIMIT = 60
GONE = (404, 410)
AI_SECONDS = 44 * 60  # from the start of the run; leaves time to recheck before GitHub stops it
LISTINGS = (ItemKind.JOB, ItemKind.SCHOLARSHIP)
STUDY = (ItemKind.PAST_PAPER, ItemKind.BOOK)


def evidence_text(items: list[NewsItem]) -> str:
    return "\n".join(f"{i.title}\n{i.text}\n{i.source.organization}" for i in items)


def sort_item(claude, item: NewsItem) -> NewsItem:
    s = agents.sort(claude, item)
    item.details, item.kind, item.clinical = s.model_dump(), s.kind, s.clinical
    if not s.relevant:
        return finish(item, ItemStatus.SKIPPED, "sort", f"Not relevant: {s.reason}")
    if not s.current:
        return finish(item, ItemStatus.SKIPPED, "sort", f"Out of date: {s.reason}")
    log(item, "sort", f"{item.get_kind_display()}{', clinical' if s.clinical else ''}: {s.reason}")
    if s.kind in LISTINGS:
        return publish.listing(item)
    if s.kind in STUDY:
        return publish.study_link(item)
    if len(item.text) < MIN_SOURCE_TEXT:
        return finish(item, ItemStatus.SKIPPED, "sort", "Too little text to write an article from")
    item.status, item.attempts = ItemStatus.SORTED, 0
    item.save()
    return item


def _story(item: NewsItem) -> str:
    return item.details.get("title") or item.title


def write_item(claude, item: NewsItem) -> NewsItem:
    recent = (
        NewsItem.objects.filter(created_at__gte=timezone.now() - STORY_WINDOW)
        .exclude(pk=item.pk)
        .select_related("source", "article")
    )
    for other in recent.filter(article__isnull=False):
        if checks.same_story(_story(item), _story(other)):
            return finish(
                item, ItemStatus.SKIPPED, "write", f"Already covered: {other.article.title}"
            )
    partners = [
        o
        for o in recent.filter(status=ItemStatus.SORTED, source__enabled=True).exclude(
            source_id=item.source_id
        )
        if checks.same_story(_story(item), _story(o))
    ][:2]  # fmt: skip
    # Readers are sent to the original, so it must open at the secure address the page links to.
    evidence = [i for i in (item, *partners) if publish.secure_url(i.url)]
    if item not in evidence:
        return finish(
            item, ItemStatus.SKIPPED, "write", "The original has no working https address"
        )
    text = evidence_text(evidence)
    draft, problems = None, []
    for attempt in (1, 2):
        draft = agents.write(claude, item, evidence, problems, draft)
        problems = checks.draft_problems(draft, text)
        verdict = None
        if not problems:
            verdict = agents.check(claude, item, evidence, draft)
            problems = list(verdict.unsupported)
            if verdict.misleading_title:
                problems.append("The title is misleading.")
        if not problems:
            break
        log(item, "check", f"Draft {attempt} refused: {'; '.join(problems)}", ok=False)
    if problems:
        return finish(item, ItemStatus.REJECTED, "check", f"Not published: {problems[0]}", ok=False)
    log(item, "check", f"Facts match {len(evidence)} source(s). {verdict.comment}")
    clinical = (
        verdict.clinical
        or any(e.clinical for e in evidence)
        or checks.is_clinical(f"{draft.title} {draft.excerpt} {draft.body}")
    )
    return publish.article(item, draft, evidence, clinical)


def _attempt(step, claude, item: NewsItem) -> None:
    """Run one step. An error costs the item an attempt, never the whole run."""
    try:
        step(claude, item)
        return
    except (llm.BudgetReached, llm.NotConfigured, llm.TimeUp):
        raise
    except llm.CallFailed as exc:
        why = str(exc)
    except ValidationError as exc:
        why = "; ".join(exc.messages)
    except Exception as exc:  # noqa: BLE001 - recorded on the item for the admin panel
        why = f"Unexpected {type(exc).__name__}: {exc}"
    item = NewsItem.objects.get(pk=item.pk)  # drop half-applied changes
    if item.finished_at:
        return
    item.attempts += 1
    if item.attempts >= MAX_ATTEMPTS:
        finish(
            item, ItemStatus.FAILED, "error", f"Gave up after {MAX_ATTEMPTS} tries: {why}", ok=False
        )
    else:
        item.save(update_fields=["attempts", "updated_at"])
        log(item, "error", f"Will try again: {why}", ok=False)


def articles_today() -> int:
    since = timezone.now() - timedelta(hours=20)  # a daily job drifts by an hour or two
    return NewsItem.objects.filter(article__created_at__gte=since).count()


def drop_stale() -> int:
    old = NewsItem.objects.filter(
        status__in=[ItemStatus.READ, ItemStatus.SORTED],
        queued_at__lt=timezone.now() - timedelta(days=STALE_DAYS),
    )
    n = 0
    for item in old:
        finish(item, ItemStatus.SKIPPED, "write", f"Waited more than {STALE_DAYS} days")
        n += 1
    return n


def recheck(fetch=safe_http.fetch, limit: int = RECHECK_LIMIT, budget_seconds: float = 240) -> dict:
    """Open the source of live records again. Gone twice in a row = taken down."""
    started, robots, out = time.monotonic(), {}, {"checked": 0, "taken_down": 0}
    live = NewsItem.objects.filter(
        status=ItemStatus.PUBLISHED, finished_at__gte=timezone.now() - timedelta(days=120)
    ).select_related("source", "article", "job", "scholarship", "past_paper", "book")
    for item in live.order_by(F("link_checked_at").asc(nulls_first=True), "pk")[:limit]:
        if time.monotonic() - started > budget_seconds:
            break
        code = None
        try:
            if safe_http.allowed_by_robots(item.url, cache=robots):
                code = fetch(item.url, max_bytes=watch.PAGE_BYTES, timeout=10)[0]
        except safe_http.FetchError:
            pass  # a slow or unreachable server is not proof that the notice is gone
        out["checked"] += 1
        item.link_checked_at = timezone.now()
        item.link_failures = item.link_failures + 1 if code in GONE else 0
        item.save(update_fields=["link_checked_at", "link_failures", "updated_at"])
        if item.link_failures >= 2:
            publish.take_down(item, "The original page no longer exists")
            out["taken_down"] += 1
    return out


def run(client=None) -> dict:
    """The scheduled task. Returns counts for the run history."""
    conf = NewsroomSettings.load()
    if not conf.enabled:
        return {"skipped": "The newsroom is switched off"}
    started = time.monotonic()
    out = watch.watch_all()
    out["expired"] = drop_stale()
    note = ""
    try:
        claude = llm.Claude(conf, client, stop_at=started + AI_SECONDS)
        waiting = NewsItem.objects.filter(
            status=ItemStatus.READ, source__enabled=True
        ).select_related("source__country")
        for item in waiting.order_by("created_at", "pk")[: conf.max_items_per_run]:
            _attempt(sort_item, claude, item)
        tried = set()
        while articles_today() < conf.max_articles_per_day:
            # Newest first; re-read each time because a story may have been merged meanwhile.
            item = (
                NewsItem.objects.filter(status=ItemStatus.SORTED, source__enabled=True)
                .exclude(pk__in=tried)
                .select_related("source__country").order_by("-created_at", "-pk").first()
            )  # fmt: skip
            if item is None:
                break
            tried.add(item.pk)
            _attempt(write_item, claude, item)
    except (llm.BudgetReached, llm.NotConfigured, llm.TimeUp) as exc:
        note = str(exc)
    out["recheck"] = recheck()
    since = conf.last_run_at or timezone.now() - timedelta(days=1)
    done = NewsItem.objects.filter(finished_at__gte=since)
    out["published"] = done.filter(status=ItemStatus.PUBLISHED).count()
    out["held_for_vet"] = done.filter(status=ItemStatus.HELD).count()
    out["note"] = note
    NewsroomSettings.objects.filter(pk=1).update(
        last_run_at=timezone.now(), runner_has_key=client is not None or llm.key_present(),
        last_note=note[:300],
    )  # fmt: skip
    return out
