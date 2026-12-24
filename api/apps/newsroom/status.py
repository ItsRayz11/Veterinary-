"""What the admin panel shows: health, cost and problems, all plain database reads."""

from datetime import timedelta

from django.db.models import Avg, Count, Q, Sum
from django.utils import timezone

from . import llm
from .models import OPEN_STATUSES, ItemStatus, NewsCall, NewsItem, NewsroomSettings, NewsSource

BROKEN_AFTER = 3
DAYS = 30


def problems(now=None) -> list[dict]:
    """Things that need a person, most serious first. Empty while the newsroom is off."""
    conf = NewsroomSettings.load()
    if not conf.enabled:
        return []
    now = now or timezone.now()
    day = now - timedelta(days=1)
    out = []

    def add(severity, text):
        out.append({"severity": severity, "text": text})

    if conf.runner_has_key is False:
        add("danger", "Newsroom has no ANTHROPIC_API_KEY where it runs: add it to GitHub secrets")
    if conf.monthly_budget_usd <= 0:
        add("warn", "Newsroom budget is $0, so it only collects pages and publishes nothing")
    elif "budget" in conf.last_note.lower():
        add("warn", f"Newsroom stopped early: {conf.last_note}")
    elif conf.last_note and conf.runner_has_key:
        add("danger", f"Newsroom stopped early: {conf.last_note}")
    calls = NewsCall.objects.filter(at__gte=day).aggregate(
        bad=Count("pk", filter=Q(ok=False)), all=Count("pk")
    )
    if calls["bad"] >= 3 and calls["bad"] * 4 >= calls["all"]:
        add("danger", f"{calls['bad']} of {calls['all']} newsroom AI calls failed in the last day")
    if n := NewsSource.objects.filter(enabled=True, consecutive_failures__gte=BROKEN_AFTER).count():
        add("warn", f"{n} newsroom website(s) failed {BROKEN_AFTER}+ days in a row")
    if n := NewsItem.objects.filter(status=ItemStatus.FAILED, finished_at__gte=day).count():
        add("warn", f"{n} newsroom item(s) stopped with an error in the last day")
    if n := NewsItem.objects.filter(status=ItemStatus.HELD, article__status="review").count():
        add("info", f"{n} newsroom article(s) wait for approval under Articles & topics")
    return out


def overview(now=None) -> dict:
    now = now or timezone.now()
    since = now - timedelta(days=DAYS)
    conf = NewsroomSettings.load()
    by_status = dict(
        NewsItem.objects.filter(
            Q(status__in=OPEN_STATUSES) | Q(finished_at__gte=since)
        ).exclude(reason="Already listed when this site was added")
        .order_by().values_list("status").annotate(n=Count("pk"))
    )  # fmt: skip
    published = (
        NewsItem.objects.filter(status=ItemStatus.PUBLISHED, finished_at__gte=since)
        .order_by().values("kind").annotate(n=Count("pk")).order_by("-n")
    )  # fmt: skip
    calls = (
        NewsCall.objects.filter(at__gte=since).order_by().values("stage", "model")
        .annotate(calls=Count("pk"), failed=Count("pk", filter=Q(ok=False)),
                  cost=Sum("cost_usd"), ms=Avg("ms"))
        .order_by("stage")
    )  # fmt: skip
    countries = (
        NewsSource.objects.order_by().values("country__iso2", "country__name")
        .annotate(total=Count("pk"), on=Count("pk", filter=Q(enabled=True)),
                  broken=Count("pk", filter=Q(enabled=True, consecutive_failures__gte=1)))
        .order_by("country__name")
    )  # fmt: skip
    errors = NewsCall.objects.filter(ok=False).order_by("-at")[:5]
    return {
        "days": DAYS,
        "enabled": conf.enabled,
        "last_run_at": conf.last_run_at,
        "last_note": conf.last_note,
        "runner_has_key": conf.runner_has_key,
        "budget_usd": str(conf.monthly_budget_usd),
        "spent_usd": str(llm.month_spend()),
        "problems": problems(now),
        "statuses": [
            {"status": s.value, "label": s.label, "count": by_status.get(s.value, 0)}
            for s in ItemStatus
        ],
        "published": [{"kind": p["kind"], "count": p["n"]} for p in published],
        "calls": [
            {
                "stage": c["stage"], "model": c["model"], "calls": c["calls"],
                "failed": c["failed"], "cost_usd": str(c["cost"] or 0),
                "seconds": round((c["ms"] or 0) / 1000, 1),
            }
            for c in calls
        ],
        "call_errors": [
            {"at": c.at, "stage": c.stage, "model": c.model, "error": c.error} for c in errors
        ],
        "countries": [
            {
                "iso2": c["country__iso2"] or "", "name": c["country__name"] or "International",
                "total": c["total"], "on": c["on"], "broken": c["broken"],
            }
            for c in countries
        ],
    }  # fmt: skip
