"""What the dose calculator needs for one medicine: reviewed doses and product strengths.

Nothing here estimates. A dose is returned only when a veterinarian or regulator status allows the
calculator to use it; a strength only when the source states mass per volume for a single active
ingredient. Anything else is returned as the source's own text for the person to read.
"""

import re
from decimal import Decimal

from django.db.models import Case, When
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.clinical.models import DoseRegimen
from apps.core.schema import untyped_schema
from apps.sources.selectors import sources_map

from .models import Generic, Product
from .serializers import DoseSerializer

MAX_PRODUCTS = 300
COMPOSITION = re.compile(r"Composition as stated by the source: ([^\n]+)")
MASS_PER_ML = re.compile(
    r"^\D*?(?P<value>\d+(?:\.\d+)?) (?P<unit>mg|g|ug|mcg) per (?P<per>\d+(?:\.\d+)?) mL$", re.I
)
# "Fixtubrand 1.5 mg/ml Oral Suspension": the registered name itself states the strength.
NAME_STRENGTH = re.compile(r"(?<![\d.,/+])(\d+(?:\.\d+)?)\s*mg\s*/\s*ml\b", re.I)
SEVERAL_ACTIVES = re.compile(r"[;,+&/]|\band\b|\d", re.I)
MG = {"mg": Decimal(1), "g": Decimal(1000), "ug": Decimal("0.001"), "mcg": Decimal("0.001")}


def _plain(value: Decimal) -> str:
    return f"{value.normalize():f}"


def stated_composition(product: Product) -> str:
    m = COMPOSITION.search(product.description or "")
    return m.group(1).strip() if m else ""


def _strength_in_name(name: str, composition: str) -> str | None:
    """Only when the source lists one active by name and the product name holds one strength."""
    found = NAME_STRENGTH.findall(name)
    amounts = re.findall(r"\d\s*(?:mg|mcg|g|iu|%)", name, re.I)
    if not composition or SEVERAL_ACTIVES.search(composition) or len(found) != 1:
        return None
    if len(amounts) != 1 or Decimal(found[0]) <= 0:
        return None
    return _plain(Decimal(found[0]))


def mg_per_ml(product: Product) -> str | None:
    """Strength in mg/mL, or None when the source does not state exactly that."""
    rows = list(product.ingredients.all())
    if len(rows) > 1:
        return None
    if rows:
        r = rows[0]
        unit = r.strength_unit.code.lower()
        if unit in MG and r.per_unit and r.per_unit.code == "mL":
            return _plain(r.strength_value * MG[unit] / r.per_value)
        return None
    text = stated_composition(product)
    m = None if ";" in text else MASS_PER_ML.match(text)
    if not m:
        return _strength_in_name(product.brand_name, text)
    if Decimal(m["value"]) <= 0 or Decimal(m["per"]) <= 0:
        return None
    return _plain(Decimal(m["value"]) * MG[m["unit"].lower()] / Decimal(m["per"]))


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def generic_dosing(request, slug):
    generic = get_object_or_404(Generic.objects.listed(), slug=slug)
    doses = list(
        DoseRegimen.objects.listed()
        .calculator_ready()
        .filter(generic=generic)
        .select_related(
            "species",
            "indication",
            "route",
            "dose_unit",
            "max_single_dose_unit",
            "country",
            "product",
        )
        .order_by("species__sort_order", "route__code", "dose_min", "pk")
    )
    rows = DoseSerializer(doses, many=True, context={"sources": sources_map(doses)}).data
    products = (
        Product.objects.listed()
        .filter(generic=generic)
        .select_related("manufacturer__country")
        .prefetch_related("ingredients__strength_unit", "ingredients__per_unit")
        # A brand the person searched for comes first, so the limit never cuts it off.
        .order_by(
            Case(When(slug=request.query_params.get("product", ""), then=0), default=1),
            "brand_name",
            "pk",
        )[:MAX_PRODUCTS]
    )
    return Response(
        {
            "name": generic.name,
            "slug": generic.slug,
            "doses": [
                {
                    **row,
                    "product": d.product.slug if d.product else None,
                    "product_name": d.product.brand_name if d.product else None,
                }
                for row, d in zip(rows, doses, strict=True)
            ],
            "products": [
                {
                    "slug": p.slug,
                    "name": p.brand_name,
                    "country": p.manufacturer.country.iso2,
                    "mg_per_ml": mg_per_ml(p),
                    "composition": stated_composition(p)[:300],
                }
                for p in products
            ],
        }
    )
