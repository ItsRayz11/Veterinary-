"""Country coverage controls: a country's pages are indexable by search engines only when its
public collection is big and well-sourced enough. Registrations count, and so do the applications
for registration that some regulators publish (always labelled as not approved). Thresholds live on
the Country row (data, not code), so no country is special-cased. Pages stay reachable for visitors
either way."""

from django.core.cache import cache
from django.db.models import Count, Q

from apps.core.models import PUBLIC_STATUSES

from .models import Country

CACHE_KEY = "country-indexable-ids"
CACHE_SECONDS = 300


def coverage_report() -> list[dict]:
    from apps.pharma.models import ListingKind, Product, ProductRegistration
    from apps.sources.models import SourceLink

    public = [s.value for s in PUBLIC_STATUSES]
    counts = {
        row["country"]: row
        for row in ProductRegistration.objects.filter(
            review_status__in=public, product__is_development_data=False
        )
        .values("country")
        .annotate(
            total=Count("pk"),
            sourced=Count("pk", filter=Q(data_source__isnull=False, last_checked_at__isnull=False)),
            products=Count("product", distinct=True),
        )
    }
    # An application has no registration: it belongs to its applicant's country (as on its page).
    applications = {
        row["manufacturer__country"]: row
        for row in Product.objects.filter(
            listing_kind=ListingKind.APPLICATION,
            review_status__in=public,
            is_development_data=False,
            registrations__isnull=True,
        )
        .values("manufacturer__country")
        .annotate(
            total=Count("pk"),
            sourced=Count(
                "pk",
                filter=Q(
                    pk__in=SourceLink.objects.filter(content_type__model="product").values(
                        "object_id"
                    )
                ),
            ),
        )
    }
    none = {"total": 0, "sourced": 0, "products": 0}
    out = []
    for c in Country.objects.filter(is_active=True):
        row, app = counts.get(c.pk, none), applications.get(c.pk, none)
        total = row["total"] + app["total"]
        pct = round(100 * (row["sourced"] + app["sourced"]) / total) if total else 0
        reasons = []
        if total < c.index_min_registrations:
            reasons.append(f"{total} of {c.index_min_registrations} official records needed")
        if pct < c.index_min_provenance_pct:
            reasons.append(f"{pct}% sourced, {c.index_min_provenance_pct}% needed")
        if c.index_mode == Country.IndexMode.NEVER:
            indexable, reasons = False, ["indexing switched off by an admin"]
        elif c.index_mode == Country.IndexMode.ALWAYS:
            indexable = True
        else:
            indexable = not reasons
        out.append(
            {
                "iso2": c.iso2,
                "name": c.name,
                "mode": c.index_mode,
                "registrations": row["total"],
                "applications": app["total"],
                "products": row["products"] + app["total"],
                "sourced_pct": pct,
                "min_registrations": c.index_min_registrations,
                "min_sourced_pct": c.index_min_provenance_pct,
                "indexable": indexable,
                "blockers": reasons,
            }
        )
    return out


def indexable_country_ids() -> frozenset[int]:
    ids = cache.get(CACHE_KEY)
    if ids is None:
        wanted = {r["iso2"] for r in coverage_report() if r["indexable"]}
        ids = frozenset(Country.objects.filter(iso2__in=wanted).values_list("pk", flat=True))
        cache.set(CACHE_KEY, ids, CACHE_SECONDS)
    return ids
