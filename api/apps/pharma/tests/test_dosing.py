"""Medicine lookup for the dose calculator: reviewed doses only, strengths only when stated."""

from decimal import Decimal

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.clinical.models import DoseRegimen, Route
from apps.companies.models import Company
from apps.core.models import ReviewStatus
from apps.countries.models import Country
from apps.pharma import dosing
from apps.pharma.models import Generic, Product
from apps.species.models import Species
from apps.units.models import Unit

pytestmark = pytest.mark.django_db
LISTED = ReviewStatus.OFFICIAL_REGULATORY


@pytest.fixture
def product(db):
    call_command("seed_reference")
    company = Company.objects.create(
        name="Fixture Co", country=Country.objects.get(iso2="US"), review_status=LISTED
    )
    generic = Generic.objects.create(name="Fixturol", review_status=LISTED)
    return Product.objects.create(
        brand_name="Fixture-1", generic=generic, manufacturer=company, review_status=LISTED
    )


def add_dose(for_product, status, **kw):
    return DoseRegimen.objects.create(
        generic=for_product.generic,
        species=Species.objects.get(slug="dog"),
        route=Route.objects.get_or_create(code="PO", defaults={"name": "Oral"})[0],
        dose_min=Decimal(1),
        dose_max=Decimal(2),
        dose_unit=Unit.objects.get(code="mg/kg"),
        review_status=status,
        **kw,
    )


def test_only_reviewed_doses_reach_the_calculator(product):
    add_dose(product, ReviewStatus.PENDING_REVIEW)
    add_dose(product, ReviewStatus.MANUFACTURER_SUPPLIED)
    url = f"/api/v1/generics/{product.generic.slug}/dosing/"
    assert APIClient().get(url).json()["doses"] == []
    add_dose(product, ReviewStatus.VERIFIED, product=product)
    (dose,) = APIClient().get(url).json()["doses"]
    assert dose["species"] == "dog" and dose["product"] == product.slug


@pytest.mark.parametrize(
    "text,expected",
    [
        ("Fixturol 1.5 mg per 1 mL", "1.5"),
        ("Fixturol 5 g per 100 mL", "50"),
        ("Fixturol 200 ug per 2 mL", "0.1"),
        ("Fixturol 25 MG", None),  # per what is not stated
        ("Fixturol 1 %", None),  # w/w or w/v is not stated
        ("Fixturol 5 mg per 1 g", None),
        ("Fixturol 5 mg per 1 mL; Otherol 2 mg per 1 mL", None),
        ("Fixturol B12 5 mg per 1 mL", None),  # a digit in the name could be misread
        ("", None),
    ],
)
def test_strength_is_read_only_when_it_is_stated_per_ml(product, text, expected):
    product.description = f"Composition as stated by the source: {text}\n\nmore" if text else ""
    assert dosing.mg_per_ml(product) == expected


@pytest.mark.parametrize(
    "name,composition,expected",
    [
        ("Fixtubrand 1.5 mg/ml Oral Suspension for Dogs", "Fixturol", "1.5"),
        ("Fixtubrand 20mg/ml Solution", "Fixturol Sodium", "20"),
        ("Fixtubrand 100 mg/ml + 50 mg/ml", "Fixturol", None),
        ("Fixtubrand 100/50 mg/ml", "Fixturol", None),
        ("Fixtubrand 5% 50 mg/ml", "Fixturol", None),
        ("Fixtubrand 50 mg/ml", "Fixturol, Otherol", None),
        ("Fixtubrand 50 mg/ml", "", None),
        ("Fixtubrand 50 mg Tablets", "Fixturol", None),
    ],
)
def test_strength_in_the_registered_name(product, name, composition, expected):
    product.brand_name = name
    if composition:
        product.description = f"Composition as stated by the source: {composition}\n\nmore"
    assert dosing.mg_per_ml(product) == expected
