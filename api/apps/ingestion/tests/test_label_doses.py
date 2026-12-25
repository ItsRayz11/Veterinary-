"""Doses are drafted only from labels that state one clear dose, and never published."""

from decimal import Decimal

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.clinical.models import DoseRegimen
from apps.companies.models import Company
from apps.core.models import ReviewStatus
from apps.countries.models import Country
from apps.ingestion import label_doses
from apps.pharma.models import Generic, Product, ProductRegistration
from apps.sources.models import has_usable_source

ACTIVE = (
    '<ingredient classCode="ACTIB"><quantity><numerator value="5" unit="mg"/>'
    '<denominator value="1" unit="mL"/></quantity><ingredientSubstance><name>FIXTUROL</name>'
    "</ingredientSubstance></ingredient>"
)


def label(text, category="NADA", routes=("ORAL",), actives=ACTIVE):
    route_xml = "".join(f'<routeCode displayName="{r}"/>' for r in routes)
    return f"""<document xmlns="urn:hl7-org:v3"><code code="50578-4"/><setId root="set-1"/>
    <author><assignedEntity><representedOrganization><name>Fixture Co</name>
    </representedOrganization></assignedEntity></author>
    <component><section><subject><manufacturedProduct><manufacturedProduct><name>Fixtubrand</name>
    {actives}</manufacturedProduct><subjectOf><approval><id extension="NADA000000"/>
    <code displayName="{category}"/></approval></subjectOf><consumedIn>
    <substanceAdministration>{route_xml}</substanceAdministration></consumedIn>
    </manufacturedProduct></subject></section>
    <section><code code="34068-7"/><text>{text}</text></section></component></document>""".encode()


CLEAR = "Give dogs 1 mg/lb (2.2 mg/kg) body weight once daily."


def test_a_clear_label_is_read():
    d, why = label_doses.read_label(label(CLEAR))
    assert why == "" and (d.species, d.dose_min, d.dose_max) == ("dog", Decimal("2.2"), d.dose_min)
    assert (d.unit, d.interval_hours, d.routes) == ("mg/kg", 24, (("PO", "Oral"),))
    assert "once daily" in d.excerpt


def test_a_rate_per_pound_alone_is_converted_and_says_so():
    d, _ = label_doses.read_label(label("Dogs: 10 mg/lb every 12 hours."))
    assert d.dose_min == Decimal("22.0460") and d.converted_from == "10 mg/lb"


@pytest.mark.parametrize(
    "xml",
    [
        label("Give dogs 1 mg/lb (4 mg/kg)."),  # the two rates disagree
        label("Give dogs 2 mg/kg, or 4 mg/kg if severe."),
        label("Give dogs 2 mg/kg. Horses: 1 mL per 100 lb."),
        label("Give dogs and cats 2 mg/kg."),
        label("Give rabbits 2 mg/kg."),
        label("Loading dose 2 mg/kg for dogs."),
        label("Give dogs one tablet."),
        label(CLEAR, category="unapproved drug other"),
        label(CLEAR, category="conditional NADA"),
        label(CLEAR, routes=("TOPICAL",)),
        label(CLEAR, actives=ACTIVE + ACTIVE.replace("FIXTUROL", "OTHEROL")),
    ],
)
def test_anything_less_clear_is_skipped(xml):
    draft, why = label_doses.read_label(xml)
    assert draft is None and why


@pytest.mark.parametrize("text", ["2 mg/kg once daily or divided twice daily", "2 mg/kg"])
def test_an_unclear_interval_is_left_empty(text):
    assert label_doses.read_label(label(f"Dogs: {text}"))[0].interval_hours is None


@pytest.mark.django_db
def test_drafts_wait_hidden_for_a_veterinarian(monkeypatch):
    call_command("seed_reference")
    us = Country.objects.get(iso2="US")
    listed = {"review_status": ReviewStatus.OFFICIAL_REGULATORY}
    product = Product.objects.create(
        brand_name="Fixtubrand",
        generic=Generic.objects.create(name="Fixturol", **listed),
        manufacturer=Company.objects.create(name="Fixture Co", country=us, **listed),
        **listed,
    )
    ProductRegistration.objects.create(
        product=product, country=us, registration_number="NADA000000", **listed
    )
    draft, _ = label_doses.read_label(label(CLEAR, routes=("INTRAMUSCULAR", "INTRAVENOUS")))
    monkeypatch.setattr(label_doses, "collect", lambda: ([draft], {}))
    assert label_doses.draft_doses()["stored"] == {"drafted": 1}
    assert label_doses.draft_doses()["stored"] == {"already has a dose record": 1}
    doses = list(DoseRegimen.objects.order_by("pk"))
    assert {d.route.code for d in doses} == {"IM", "IV"}
    assert all(d.review_status == ReviewStatus.PENDING_REVIEW for d in doses)
    assert all(has_usable_source(d) and CLEAR in d.notes for d in doses)
    body = APIClient().get(f"/api/v1/generics/{product.generic.slug}/dosing/").json()
    assert body["doses"] == [] and body["products"][0]["name"] == "Fixtubrand"
