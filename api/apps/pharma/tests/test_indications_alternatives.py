"""Other brands on a product page, links to the generic's sections, and browsing by condition."""

from decimal import Decimal

import pytest
from django.core.management import call_command
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.clinical.models import ClinicalNote, DoseRegimen, Indication, Route
from apps.pharma.models import Generic, Product
from apps.species.models import Species
from apps.units.models import Unit

PRODUCT = "/api/v1/products/dev-enro-1/"


@pytest.fixture
def api(db):
    call_command("seed_dev_catalog")
    return APIClient()


def add_dose(species="dog", indication="Fixture condition", **extra):
    """An invented dose (round numbers, development data): checks wiring, never a clinical value."""
    route, _ = Route.objects.get_or_create(code="SC", defaults={"name": "Subcutaneous"})
    values = {
        "generic": Generic.objects.get(slug="enrofloxacin"),
        "species": Species.objects.get(slug=species),
        "indication": Indication.objects.get_or_create(name=indication)[0] if indication else None,
        "route": route,
        "dose_unit": Unit.objects.get(code="mg/kg"),
        "dose_min": Decimal("1"),
        "dose_max": Decimal("2"),
        "is_development_data": True,
    }
    return DoseRegimen.objects.create(**{**values, **extra})


def clone(brand, **extra):
    base = Product.objects.get(slug="dev-enro-1")
    values = {
        "brand_name": brand,
        "generic": base.generic,
        "manufacturer": base.manufacturer,
        "is_development_data": True,
    }
    return Product.objects.create(**{**values, **extra})


def test_product_lists_other_brands_of_the_same_generic_without_itself(api):
    alt = api.get(PRODUCT).json()["alternatives"]
    assert alt["total"] == 1
    (other,) = alt["items"]
    assert other["slug"] == "dev-enro-2" and other["countries"] == ["PK"]
    assert other["manufacturer"] and other["packs"]


def test_brands_registered_in_the_same_country_come_first(api):
    clone("AAA unregistered")
    names = [i["brand_name"] for i in api.get(PRODUCT).json()["alternatives"]["items"]]
    assert names == ["DEV-Enro 2", "AAA unregistered"]


def test_hidden_brands_are_neither_listed_nor_counted(api):
    clone("Hidden brand", is_development_data=False)  # default status: needs verification
    alt = api.get(PRODUCT).json()["alternatives"]
    assert alt["total"] == 1 and len(alt["items"]) == 1


def test_long_brand_lists_are_capped_but_counted_and_cost_no_extra_queries(api):
    with CaptureQueriesContext(connection) as before:
        api.get(PRODUCT)
    for n in range(20):
        clone(f"Clone {n:02}")
    with CaptureQueriesContext(connection) as after:
        alt = api.get(PRODUCT).json()["alternatives"]
    assert alt["total"] == 21 and len(alt["items"]) == 12
    assert len(after) <= len(before)


def test_reference_names_only_what_the_generic_page_really_shows(api):
    assert api.get(PRODUCT).json()["reference"] == {"dose_species": [], "safety_notes": 0}
    add_dose("dog")
    add_dose("dog", indication="Another condition")
    add_dose("cat", is_development_data=False)  # not reviewed
    ClinicalNote.objects.create(
        generic=Generic.objects.get(slug="enrofloxacin"),
        kind="warning",
        text="Fixture note",
        is_development_data=True,
    )
    assert api.get(PRODUCT).json()["reference"] == {"dose_species": ["Dog"], "safety_notes": 1}


def test_indications_list_only_conditions_with_a_public_dose(api):
    Indication.objects.create(name="Never used")
    add_dose(indication="Unreviewed condition", is_development_data=False)
    assert api.get("/api/v1/indications/").json() == []
    add_dose("dog")
    add_dose("cat")
    assert api.get("/api/v1/indications/").json() == [
        {"name": "Fixture condition", "slug": "fixture-condition", "generic_count": 1}
    ]


def test_indication_page_groups_species_and_404s_when_nothing_is_public(api):
    add_dose("dog")
    add_dose("cat")
    add_dose("cattle", is_development_data=False)
    data = api.get("/api/v1/indications/fixture-condition/").json()
    (medicine,) = data["generics"]
    assert medicine["slug"] == "enrofloxacin" and set(medicine["species"]) == {"Dog", "Cat"}
    add_dose(indication="Unreviewed condition", is_development_data=False)
    assert api.get("/api/v1/indications/unreviewed-condition/").status_code == 404
    assert api.get("/api/v1/indications/nope/").status_code == 404


def test_indications_disappear_with_their_hidden_generic(api, settings):
    add_dose("dog")
    settings.SHOW_DEVELOPMENT_DATA = False
    assert api.get("/api/v1/indications/").json() == []
    assert api.get("/api/v1/indications/fixture-condition/").status_code == 404


def test_search_and_dose_rows_lead_to_the_condition(api):
    add_dose("dog")
    add_dose("cat")
    hit = {"name": "Fixture condition", "slug": "fixture-condition"}
    assert api.get("/api/v1/search/?q=condition fixture").json()["indications"] == [hit]
    assert api.get("/api/v1/search/?q=enro").json()["indications"] == []
    assert api.get("/api/v1/search/?q=e").json()["indications"] == []
    doses = api.get("/api/v1/generics/enrofloxacin/").json()["doses"]
    assert {d["indication_slug"] for d in doses} == {"fixture-condition"}
