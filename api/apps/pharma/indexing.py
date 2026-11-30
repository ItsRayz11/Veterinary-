"""Which catalogue pages search engines may index (see apps.countries.coverage).

Clinically reviewed records are always indexable. An official listing is indexable only when it
belongs to a country whose collection passed its coverage thresholds, so a half-filled country
never appears in search results as a thin site. An official-listing generic also needs clinical
content of its own (an overview, or a reviewed dose or safety note): without it the page only
repeats its product pages, which are indexed instead. Development data is never indexable."""

from django.db.models import BooleanField, Exists, ExpressionWrapper, OuterRef, Q, Value

from apps.clinical.models import ClinicalNote, DoseRegimen
from apps.core.models import PUBLIC_STATUSES, ReviewStatus
from apps.countries.coverage import indexable_country_ids

from .models import Generic, Product, ProductRegistration

SIGNED = [ReviewStatus.EXPERT_REVIEWED, ReviewStatus.VERIFIED]
PUBLIC = [s.value for s in PUBLIC_STATUSES]


def _in_ready_country():
    return Exists(
        ProductRegistration.objects.filter(
            product=OuterRef("pk"),
            review_status__in=PUBLIC,
            country_id__in=indexable_country_ids(),
        )
    )


def _generic_has_content():
    """What the drug page shows as clinical content: an overview (description or mechanism), or a
    publicly visible generic-level dose or safety note. Product-specific doses are shown on product
    pages, not here, and development data never counts."""
    shown = {"generic": OuterRef("pk"), "review_status__in": PUBLIC, "is_development_data": False}
    return (
        ~Q(description="")
        | ~Q(mechanism="")
        | Q(Exists(DoseRegimen.objects.filter(product__isnull=True, **shown)))
        | Q(Exists(ClinicalNote.objects.filter(**shown)))
    )


def annotate_indexable(qs):
    """Adds `indexable` (bool) to a Product, Generic or Company queryset."""
    model = qs.model
    content = Q(Value(True))
    if model is Product:
        ready = _in_ready_country()
    elif model is Generic:
        content = _generic_has_content()
        ready = Exists(
            Product.objects.filter(generic=OuterRef("pk")).filter(
                Exists(
                    ProductRegistration.objects.filter(
                        product=OuterRef("pk"),
                        review_status__in=PUBLIC,
                        country_id__in=indexable_country_ids(),
                    )
                )
            )
        )
    else:  # Company
        ready = Exists(
            Product.objects.filter(manufacturer=OuterRef("pk")).filter(
                Exists(
                    ProductRegistration.objects.filter(
                        product=OuterRef("pk"),
                        review_status__in=PUBLIC,
                        country_id__in=indexable_country_ids(),
                    )
                )
            )
        )
    return qs.annotate(_ready=ready).annotate(
        indexable=ExpressionWrapper(
            (Q(review_status__in=SIGNED) | (Q(review_status__in=PUBLIC) & Q(_ready=True) & content))
            & Q(is_development_data=False),
            output_field=BooleanField(),
        )
    )


def is_indexable(obj) -> bool:
    row = (
        annotate_indexable(type(obj).objects.filter(pk=obj.pk))
        .values_list("indexable", flat=True)
        .first()
    )
    return bool(row)
