"""Watcher and reader: find new pages on the registered websites and read them. No AI, no cost."""

import re
import time
from collections.abc import Callable
from urllib.parse import urlparse

from django.db.models import F
from django.utils import timezone

from apps.automation import safe_http
from apps.automation.tasks import parse_feed

from . import extract
from .models import ItemStatus, NewsEvent, NewsItem, NewsSource, SourceType

NEW_PER_RUN = 6  # per source and day
FIRST_RUN = 3  # the first visit takes only the newest few; the rest is old news
PAGE_BYTES = 3_000_000
DEADLINE = 30
BROKEN_AFTER = 3
# Only these: an admin may switch the site off while it is being read.
RUN_FIELDS = [
    "last_run_at", "last_ok_at", "last_error", "consecutive_failures", "last_found", "updated_at",
]  # fmt: skip
VET_WORDS = re.compile(
    r"\b(veterin\w*|vets?|dvm|animal\w*|livestock|cattle|buffalo\w*|cows?|goats?|sheep|camels?|"
    r"horses?|equine|donkeys?|poultry|chickens?|dairy|milk|meat|fisher\w*|aquacultur\w*|"
    r"wildlife|zoolog\w*|zoono\w*|one health|para-?vet\w*|slaughter\w*|pets?|bovine|avian|"
    r"theriogenolog\w*)\b",
    re.I,
)

Fetch = Callable[..., tuple[int, bytes, str]]


def log(item: NewsItem, stage: str, message: str, ok: bool = True) -> None:
    NewsEvent.objects.create(item=item, stage=stage, message=message[:600], ok=ok)


def finish(item: NewsItem, status: str, stage: str, reason: str, ok: bool = True) -> NewsItem:
    item.status, item.reason, item.finished_at = status, reason[:400], timezone.now()
    item.save()
    log(item, stage, reason, ok)
    return item


def _get(url: str, robots: dict, fetch: Fetch) -> bytes:
    deadline = time.monotonic() + DEADLINE
    if not safe_http.allowed_by_robots(url, cache=robots, deadline=deadline):
        raise safe_http.FetchError("robots.txt does not allow reading this page (or is unclear).")
    status, body, _ = fetch(url, max_bytes=PAGE_BYTES, deadline=deadline)
    if status != 200:
        raise safe_http.FetchError(f"HTTP {status}")
    return body


def candidates(source: NewsSource, body: bytes) -> list[tuple[str, str, str]]:
    """(address, title, summary) of everything the page or feed lists, newest first as shown."""
    if source.type == SourceType.FEED:
        rx = re.compile(source.link_pattern, re.I)
        rows = {}
        for i in parse_feed(body):
            url = extract.clean_url(source.url, i["link"])
            if url and len(url) <= 1000 and rx.search(url):
                rows.setdefault(
                    url, (url, extract.safe(i["title"])[:300], extract.safe(i["summary"]))
                )
        return list(rows.values())
    html = extract.decode(body)
    return [(u, t, "") for u, t in extract.links(html, source.url, source.link_pattern)]


def watch(source: NewsSource, robots: dict, fetch: Fetch = safe_http.fetch) -> int:
    """Record pages not seen before. Failures are stored on the source, never raised."""
    first = source.last_ok_at is None
    now = timezone.now()
    source.last_run_at = now
    try:
        found = candidates(source, _get(source.url, robots, fetch))
        if not found:
            raise safe_http.FetchError("No links found: the page layout may have changed.")
    except safe_http.FetchError as exc:
        source.last_error = str(exc)[:300]
        source.consecutive_failures += 1
        source.last_found = 0
        source.save(update_fields=RUN_FIELDS)
        return 0
    known = set(
        NewsItem.objects.filter(url__in=[u for u, _, _ in found]).values_list("url", flat=True)
    )
    fresh = [f for f in found if f[0] and f[0] not in known]
    take = FIRST_RUN if first else NEW_PER_RUN
    for url, title, summary in fresh[:take]:
        item = NewsItem.objects.create(source=source, url=url, title=title, text=summary)
        log(item, "watch", f"Found on {source.name}")
    if first:  # remember older links so they are never picked up later
        NewsItem.objects.bulk_create(
            [
                NewsItem(source=source, url=u, title=t, status=ItemStatus.SKIPPED,
                         reason="Already listed when this site was added", finished_at=now)
                for u, t, _ in fresh[take:]
            ],
            ignore_conflicts=True,
        )  # fmt: skip
    source.last_ok_at, source.last_error, source.consecutive_failures = now, "", 0
    source.last_found = min(len(fresh), take)
    source.save(update_fields=RUN_FIELDS)
    return source.last_found


def is_document(url: str) -> bool:
    return urlparse(url).path.lower().endswith((".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png"))


def read(item: NewsItem, robots: dict, fetch: Fetch = safe_http.fetch) -> NewsItem:
    """Fetch the page and keep its text. PDFs and scans are represented by their link text only."""
    body = b"" if is_document(item.url) else _get(item.url, robots, fetch)
    if not body or extract.is_binary(body):
        if not item.title:
            return finish(item, ItemStatus.SKIPPED, "read", "A document without a readable title")
        item.text = item.title
        note = "The notice is a PDF or image: only its title is used"
    else:
        html = extract.decode(body)
        title, text = extract.page(html, item.url)
        item.title = item.title or title or item.url[:300]
        item.text = text or item.text
        note = f"Read {len(item.text):,} characters"
    if not item.source.vet_only and not VET_WORDS.search(f"{item.title}\n{item.text}"):
        return finish(item, ItemStatus.SKIPPED, "read", "No veterinary or livestock content")
    item.status, item.attempts = ItemStatus.READ, 0
    item.save()
    log(item, "read", note)
    return item


def watch_all(clock=time.monotonic, budget_seconds: float = 1500, pause=time.sleep) -> dict:
    """Every enabled source once, longest-unvisited first, one request at a time."""
    started, robots = clock(), {}
    out = {"sources": 0, "source_errors": 0, "found": 0, "read": 0, "unfinished": False}
    sources = NewsSource.objects.filter(enabled=True).order_by(
        F("last_run_at").asc(nulls_first=True), "pk"
    )
    for s in sources:
        if clock() - started > budget_seconds:
            out["unfinished"] = True
            break
        out["sources"] += 1
        try:
            out["found"] += watch(s, robots)
        except Exception as exc:  # noqa: BLE001 - one odd site must not stop the others
            s.last_error = f"Unexpected {type(exc).__name__}: {exc}"[:300]
            NewsSource.objects.filter(pk=s.pk).update(
                last_run_at=timezone.now(), last_error=s.last_error,
                consecutive_failures=F("consecutive_failures") + 1,
            )  # fmt: skip
        out["source_errors"] += bool(s.last_error)
    waiting = NewsItem.objects.filter(status=ItemStatus.NEW, source__enabled=True)
    for item in waiting.select_related("source"):
        if clock() - started > budget_seconds:
            out["unfinished"] = True
            break
        pause(1)  # be gentle with small university servers
        try:
            out["read"] += read(item, robots).status == ItemStatus.READ
        except Exception as exc:  # noqa: BLE001 - recorded on the item, the run goes on
            if not isinstance(exc, safe_http.FetchError):
                exc = f"unexpected {type(exc).__name__}"
                item = NewsItem.objects.select_related("source").get(pk=item.pk)
            item.attempts += 1
            if item.attempts >= BROKEN_AFTER:
                finish(item, ItemStatus.FAILED, "read", f"Could not be read: {exc}", ok=False)
            else:
                item.save(update_fields=["attempts", "updated_at"])
                log(item, "read", f"Could not be read, will try again: {exc}", ok=False)
    return out
