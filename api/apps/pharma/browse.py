"""Browse endpoints: species, drug classes and country landing pages (reviewed data only)."""

from django.core.paginator import Paginator
from django.db.models import Count, F, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.clinical.models import DoseRegimen, Indication
from apps.core.models import ReviewStatus
from apps.core.schema import untyped_schema
from apps.countries.coverage import coverage_report
from apps.countries.models import Country
from apps.species.models import Species

from . import selectors
from .models import (
    DrugClass,
    Generic,
    ListingKind,
    Product,
    ProductRegistration,
    RegistrationSpecies,
)
from .serializers import GenericListSerializer, ProductBriefSerializer

COUNTRY_PAGE_SIZE = 50
CLASS_BRANDS = 4  # brand names shown beside each medicine


def _descendant_ids(model, root) -> list[int]:
    """The node and everything below it (trees here are shallow)."""
    ids, frontier = [root.pk], [root.pk]
    while frontier:
        frontier = list(model.objects.filter(parent_id__in=frontier).values_list("pk", flat=True))
        ids.extend(frontier)
    return ids


def authorized_medicines(species_ids: list[int]) -> list[dict]:
    """Medicines whose regulator-stated target species include this species (or a child of it).

    Built from individual authorisations (product + country), never from the ingredient alone.
    Shows reviewed registrations and, labelled, unreviewed imported ones (same rule as listings).
    """
    registrations = ProductRegistration.objects.listed().filter(
        pk__in=RegistrationSpecies.objects.filter(species_id__in=species_ids).values("registration")
    )
    rows = registrations.values_list(
        "product__generic__slug",
        "product__generic__name",
        "product__generic__drug_class__name",
        "country__iso2",
        "review_status",
        "status",
    )
    by_generic: dict[str, dict] = {}
    for slug, name, cls, iso2, review, status in rows:
        g = by_generic.setdefault(
            slug,
            {
                "slug": slug,
                "name": name,
                "drug_class": cls,
                "authorizations": 0,
                "countries": set(),
                "unverified": False,
                "in_force": 0,
            },
        )
        g["authorizations"] += 1
        g["countries"].add(iso2)
        g["unverified"] = g["unverified"] or review == ReviewStatus.IMPORTED_UNVERIFIED
        g["in_force"] += status == "registered"
    return [
        {**g, "countries": sorted(g["countries"])}
        for g in sorted(by_generic.values(), key=lambda g: g["name"].lower())
    ]


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def species_detail(request, slug):
    species = get_object_or_404(Species.objects.select_related("parent"), slug=slug)
    ids = _descendant_ids(Species, species)
    doses = DoseRegimen.objects.listed().filter(species_id__in=ids, product__isnull=True)
    dose_counts = dict(doses.values_list("generic").annotate(n=Count("pk")))
    generics = (
        Generic.objects.listed()
        .filter(pk__in=dose_counts)
        .select_related("drug_class")
        .order_by("name")
    )
    return Response(
        {
            "authorized_medicines": authorized_medicines(ids),
            "slug": species.slug,
            "name": species.name,
            "is_food_producing": species.is_food_producing,
            "parent": {"slug": species.parent.slug, "name": species.parent.name}
            if species.parent
            else None,
            "children": [{"slug": c.slug, "name": c.name} for c in species.children.all()],
            "generics": [
                {**GenericListSerializer(g).data, "dose_count": dose_counts[g.pk]} for g in generics
            ],
        }
    )


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def drug_class_list(request):
    direct = dict(
        Generic.objects.listed()
        .exclude(drug_class__isnull=True)
        .values_list("drug_class")
        .annotate(n=Count("pk"))
        .values_list("drug_class", "n")
    )
    classes = list(DrugClass.objects.select_related("parent"))
    children: dict[int | None, list[int]] = {}
    for c in classes:
        children.setdefault(c.parent_id, []).append(c.pk)
    totals: dict[int, int] = {}

    def total(pk: int) -> int:
        """Generics in this class and everything below it, matching what the detail page lists."""
        if pk not in totals:
            totals[pk] = direct.get(pk, 0) + sum(total(k) for k in children.get(pk, []))
        return totals[pk]

    return Response(
        [
            {
                "slug": c.slug,
                "name": c.name,
                "parent": c.parent.slug if c.parent else None,
                "generic_count": total(c.pk),
            }
            for c in classes
        ]
    )


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def drug_class_detail(request, slug):
    cls = get_object_or_404(DrugClass.objects.select_related("parent"), slug=slug)
    ancestors, node = [], cls.parent
    while node is not None:
        ancestors.insert(0, {"slug": node.slug, "name": node.name})
        node = node.parent
    generics = (
        Generic.objects.listed()
        .filter(drug_class_id__in=_descendant_ids(DrugClass, cls))
        .select_related("drug_class")
        .order_by("name")
    )
    # Medicines are known by brand in some places and by generic name in others: give both.
    products = Product.objects.listed().filter(generic__in=generics)
    brands: dict[int, list[str]] = {}
    for generic_id, name in products.order_by("brand_name", "pk").values_list(
        "generic_id", "brand_name"
    ):
        names = brands.setdefault(generic_id, [])
        if name not in names:
            names.append(name)
    return Response(
        {
            "slug": cls.slug,
            "name": cls.name,
            "ancestors": ancestors,
            "children": [{"slug": c.slug, "name": c.name} for c in cls.children.all()],
            "generics": [
                {
                    **row,
                    "brands": brands.get(g.pk, [])[:CLASS_BRANDS],
                    "brand_count": len(brands.get(g.pk, [])),
                }
                for g, row in zip(
                    generics, GenericListSerializer(generics, many=True).data, strict=True
                )
            ],
            "brand_count": sum(len(names) for names in brands.values()),
            "company_count": products.order_by().values("manufacturer").distinct().count(),
            "countries": sorted(
                # Without order_by() the default ordering defeats distinct(): one row per product.
                products.exclude(registrations=None)
                .order_by()
                .values_list("registrations__country__iso2", flat=True)
                .distinct()
            ),
        }
    )


def _doses_for_indications():
    """Public reference doses that state what they are for. Nothing is inferred from free text."""
    return DoseRegimen.objects.listed().filter(
        product__isnull=True,
        indication__isnull=False,
        generic__in=Generic.objects.listed(),
    )


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def indication_list(request):
    """Conditions with at least one public dose; an empty one is never offered."""
    return Response(
        list(
            _doses_for_indications()
            .values("indication__name", "indication__slug")
            .annotate(
                name=F("indication__name"),
                slug=F("indication__slug"),
                generic_count=Count("generic", distinct=True),
            )
            .order_by("name")
            .values("name", "slug", "generic_count")
        )
    )


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def indication_detail(request, slug):
    indication = get_object_or_404(Indication, slug=slug)
    rows = (
        _doses_for_indications()
        .filter(indication=indication)
        .order_by("generic__name", "species__sort_order", "species__name")
        .values_list("generic__slug", "generic__name", "generic__drug_class__name", "species__name")
    )
    medicines: dict[str, dict] = {}
    for generic_slug, name, drug_class, species in rows:
        m = medicines.setdefault(
            generic_slug,
            {"slug": generic_slug, "name": name, "drug_class": drug_class, "species": []},
        )
        if species not in m["species"]:
            m["species"].append(species)
    if not medicines:
        raise Http404
    return Response(
        {"name": indication.name, "slug": indication.slug, "generics": list(medicines.values())}
    )


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def country_detail(request, iso2):
    """One country and one page of its products (`?page=N`; a page past the end answers the last).

    Paged because a national list runs to thousands: sent whole it was 2.9 MB and took about 20 s,
    longer than the website waits and too big for it to cache.
    """
    country = get_object_or_404(Country, iso2=iso2.upper(), is_active=True)
    registered = ProductRegistration.objects.listed().filter(country=country).values("product")
    products = (
        Product.objects.listed()
        .filter(
            Q(pk__in=registered)
            | Q(
                review_status=ReviewStatus.IMPORTED_UNVERIFIED,
                manufacturer__country=country,
            )
            # An application has no registration, so it belongs to its applicant's country.
            | Q(listing_kind=ListingKind.APPLICATION, manufacturer__country=country)
        )
        .select_related("generic", "manufacturer__country")
        .prefetch_related(selectors.public_registrations())
        .order_by("generic__name", "brand_name", "pk")
    )
    pages = Paginator(products, COUNTRY_PAGE_SIZE)
    page = pages.get_page(request.query_params.get("page"))
    return Response(
        {
            "iso2": country.iso2,
            "name": country.name,
            "currency": country.currency_code,
            "regulator": country.regulator_name,
            "coverage": next(r for r in coverage_report() if r["iso2"] == country.iso2),
            "product_count": pages.count,
            "page": page.number,
            "pages": pages.num_pages,
            "products": ProductBriefSerializer(page.object_list, many=True).data,
        }
    )
