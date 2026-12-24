from django.db.models import Count, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status as http
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.models import Role
from apps.accounts.permissions import HasRole, IsEditor, IsModerator
from apps.content.models import Article
from apps.core.crud import apply, crud_views, simple_row, val
from apps.core.models import AuditLog
from apps.core.schema import untyped_schema
from apps.opportunities.models import Job, Scholarship

from . import publish, status
from .models import ItemStatus, NewsItem, NewsroomSettings, NewsSource
from .watch import log

PAGE = 50
SETTINGS_FIELDS = [
    "enabled", "monthly_budget_usd", "max_articles_per_day", "max_items_per_run", "sort_model",
    "write_model", "check_model",
]  # fmt: skip
SOURCE_FIELDS = [
    "name", "organization", "country", "url", "type", "link_pattern", "vet_only", "enabled",
]  # fmt: skip


class IsAdminRole(HasRole):
    roles = frozenset({Role.ADMIN})


@untyped_schema
@api_view(["GET"])
@permission_classes([IsEditor])
def overview(request):
    return Response(status.overview())


@untyped_schema
@api_view(["GET", "PATCH"])
@permission_classes([IsAdminRole])
def newsroom_settings(request):
    from django.core.exceptions import ValidationError

    conf = NewsroomSettings.load()
    if request.method == "PATCH":
        before = {f: val(conf, f) for f in SETTINGS_FIELDS}
        try:
            changed = apply(conf, SETTINGS_FIELDS, request.data)
            conf.full_clean()
        except ValidationError as exc:
            return Response({"detail": "; ".join(exc.messages)}, status=http.HTTP_400_BAD_REQUEST)
        conf.save()
        if changed:
            AuditLog.objects.create(
                actor=request.user, action="newsroom_settings_changed",
                object_type=conf._meta.label, object_id="1",
                before={f: before[f] for f in changed},
                after={f: val(conf, f) for f in changed},
            )  # fmt: skip
    return Response(simple_row(SETTINGS_FIELDS)(conf))


def _source_extra(s: NewsSource) -> dict:
    return {
        "country_name": s.country.name if s.country else "International",
        "last_run_at": s.last_run_at,
        "last_ok_at": s.last_ok_at,
        "last_error": s.last_error,
        "consecutive_failures": s.consecutive_failures,
        "published": getattr(s, "n_published", 0),
    }


sources, source_update = crud_views(
    NewsSource, fields=SOURCE_FIELDS, perm=IsAdminRole, name="newsroom_source",
    row=simple_row(SOURCE_FIELDS, _source_extra),
    queryset=lambda: NewsSource.objects.select_related("country")
    .annotate(n_published=Count("items", filter=Q(items__status=ItemStatus.PUBLISHED)))
    .order_by("-consecutive_failures", "name"),
)  # fmt: skip


@untyped_schema
@api_view(["POST"])
@permission_classes([IsAdminRole])
def country_switch(request, iso2, action):
    """Start or pause every website of one country ("INT" = international)."""
    where = Q(country__isnull=True) if iso2 == "INT" else Q(country__iso2=iso2.upper())
    n = NewsSource.objects.filter(where).update(enabled=action == "resume")
    AuditLog.objects.create(
        actor=request.user, action=f"newsroom_country_{action}", object_type="countries.Country",
        object_id=iso2, after={"sources": n},
    )  # fmt: skip
    return Response({"sources": n})


def _public_path(item: NewsItem) -> str:
    obj = item.output
    if item.status != ItemStatus.PUBLISHED or obj is None:
        return ""
    if isinstance(obj, Article):
        return f"/blog/{obj.slug}"
    if isinstance(obj, Job):
        return f"/jobs/{obj.pk}"
    if isinstance(obj, Scholarship):
        return f"/scholarships/{obj.pk}"
    return "/study/past-papers" if item.past_paper_id else "/study/books"


def _item(item: NewsItem) -> dict:
    return {
        "id": item.pk,
        "title": item.details.get("title") or item.title,
        "url": item.url,
        "source": item.source.name,
        "status": item.status,
        "status_label": item.get_status_display(),
        "kind": item.get_kind_display() if item.kind else "",
        "clinical": item.clinical,
        "reason": item.reason,
        "attempts": item.attempts,
        "found_at": item.created_at,
        "finished_at": item.finished_at,
        "public_path": _public_path(item),
        "link_ok": item.link_failures == 0 if item.link_checked_at else None,
        "cost_usd": str(getattr(item, "cost", None) or 0),
    }


def _items():
    return NewsItem.objects.select_related(
        "source", "article", "job", "scholarship", "past_paper", "book"
    ).annotate(cost=Sum("calls__cost_usd"))


@untyped_schema
@api_view(["GET"])
@permission_classes([IsEditor])
def items(request):
    qs = _items().exclude(reason="Already listed when this site was added")
    if (s := request.query_params.get("status")) in ItemStatus.values:
        qs = qs.filter(status=s)
    if q := request.query_params.get("q", "").strip()[:80]:
        qs = qs.filter(Q(title__icontains=q) | Q(source__name__icontains=q))
    try:
        page = max(1, min(int(request.query_params.get("page", 1)), 1000))
    except ValueError:
        page = 1
    start = (page - 1) * PAGE
    return Response(
        {"count": qs.count(), "page_size": PAGE,
         "results": [_item(i) for i in qs.order_by("-updated_at", "-pk")[start : start + PAGE]]}
    )  # fmt: skip


@untyped_schema
@api_view(["GET"])
@permission_classes([IsEditor])
def item_detail(request, pk):
    item = get_object_or_404(_items(), pk=pk)
    return Response(
        _item(item)
        | {
            "events": [
                {"at": e.at, "stage": e.stage, "ok": e.ok, "message": e.message}
                for e in item.events.all()
            ],
            "calls": [
                {
                    "at": c.at, "stage": c.stage, "model": c.model, "ok": c.ok, "error": c.error,
                    "input_tokens": c.input_tokens, "output_tokens": c.output_tokens,
                    "cost_usd": str(c.cost_usd), "seconds": round(c.ms / 1000, 1),
                }
                for c in item.calls.order_by("at")
            ],
            "text": item.text[:4000],
        }
    )  # fmt: skip


@untyped_schema
@api_view(["POST"])
@permission_classes([IsModerator])
def item_action(request, pk, action):
    item = get_object_or_404(_items(), pk=pk)
    if action == "take-down":
        if item.status != ItemStatus.PUBLISHED:
            return Response({"detail": "This item is not published."}, status=409)
        publish.take_down(item, f"Taken down by {request.user.username}", request.user)
    else:  # retry
        if item.output is not None or item.status not in (
            ItemStatus.FAILED, ItemStatus.REJECTED, ItemStatus.SKIPPED
        ):  # fmt: skip
            return Response({"detail": "Only unpublished, finished items can be retried."}, 409)
        item.status, item.attempts, item.finished_at = ItemStatus.NEW, 0, None
        item.queued_at = timezone.now()
        item.reason, item.merged_into = "", None
        item.save()
        log(item, "retry", f"Queued again by {request.user.username}")
    return Response(_item(get_object_or_404(_items(), pk=pk)))
