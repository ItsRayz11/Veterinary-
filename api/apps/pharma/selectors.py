"""Read queries for the pharma catalogue. Always prefetch to avoid N+1."""

from django.db.models import Exists, OuterRef, Prefetch

from apps.clinical.models import ClinicalNote, DoseRegimen

from .models import Generic, Product, ProductPack, ProductRegistration

ALTERNATIVES = 12  # other brands shown on a product page; the generic page lists them all


def public_generic_detail(slug: str) -> Generic:
    return (
        Generic.objects.listed()
        .select_related("drug_class")
        .prefetch_related("synonyms", "ingredients")
        .get(slug=slug)
    )


def public_registrations():
    """Prefetch that only carries reviewed registrations (never leak unreviewed ones)."""
    return Prefetch(
        "registrations",
        queryset=ProductRegistration.objects.listed()
        .select_related("country", "data_source")
        .prefetch_related("target_species__species"),
    )


def brands_for_generic(generic: Generic, country_iso2: str | None = None):
    qs = (
        Product.objects.listed()
        .filter(generic=generic)
        .select_related("generic", "manufacturer", "manufacturer__country")
        .prefetch_related(public_registrations(), "packs__dosage_form", "packs__pack_size_unit")
    )
    if country_iso2:
        qs = qs.filter(
            pk__in=ProductRegistration.objects.listed()
            .filter(country__iso2=country_iso2)
            .values("product")
        )
    return qs


def products_for_company(company):
    return (
        Product.objects.listed()
        .filter(manufacturer=company)
        .select_related("generic")
        .order_by("generic__name", "brand_name")
    )


def alternatives(product: Product) -> dict:
    """Other listed brands of the same generic, those registered in the same country first."""
    others = Product.objects.listed().filter(generic_id=product.generic_id).exclude(pk=product.pk)
    here = {r.country_id for r in product.registrations.all()}
    shown = (
        others.annotate(
            same_country=Exists(
                ProductRegistration.objects.listed().filter(
                    product=OuterRef("pk"), country_id__in=here
                )
            )
        )
        .select_related("manufacturer")
        .prefetch_related(
            Prefetch(
                "registrations",
                queryset=ProductRegistration.objects.listed().select_related("country"),
            ),
            Prefetch(
                "packs",
                queryset=ProductPack.objects.select_related("dosage_form", "pack_size_unit"),
            ),
        )
        .order_by("-same_country", "brand_name", "pk")[:ALTERNATIVES]
    )
    return {
        "total": others.count(),
        "items": [
            {
                "brand_name": p.brand_name,
                "slug": p.slug,
                "manufacturer": p.manufacturer.name,
                "listing_kind": p.listing_kind,
                "countries": sorted({r.country.iso2 for r in p.registrations.all()}),
                "packs": [
                    f"{k.dosage_form.name} {k.pack_size_value.normalize():f} "
                    f"{k.pack_size_unit.code}"
                    for k in p.packs.all()
                ],
            }
            for p in shown
        ],
    }


def generic_reference(generic_id: int) -> dict:
    """What the generic's page holds, so a brand page links only to sections that exist."""
    doses = DoseRegimen.objects.listed().filter(generic_id=generic_id, product__isnull=True)
    return {
        "dose_species": list(
            doses.order_by("species__sort_order", "species__name")
            .values_list("species__name", flat=True)
            .distinct()
        ),
        "safety_notes": ClinicalNote.objects.listed().filter(generic_id=generic_id).count(),
    }
