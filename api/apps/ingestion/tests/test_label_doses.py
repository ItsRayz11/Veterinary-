"""Doses are drafted only from labels that state one clear dose, and never published."""

from dataclasses import replace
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


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        # A daily total is never stored as if it were one dose.
        (
            "Give dogs a total daily dose of 0.8 mg/kg. The total daily dose should be divided into "
            "2 equal portions administered approximately 12 hours apart.",
            ("0.4", 12, None, None, None),
        ),
        (
            "Dogs: 2 mg/kg/day, as a single daily dose or divided twice daily.",
            ("2", 24, None, None, None),
        ),
        ("Dogs: 3 mg/kg every 6 hours.", ("3", 6, None, None, None)),
        (
            "Dogs: 3 mg/kg twice daily for five consecutive days. The total dose volume will be "
            "divided over multiple syringe draws.",
            ("3", 12, 5, 5, None),
        ),
        (
            "The daily dose for dogs is 3 mg/kg for 3 days in a row. Treat for three days in a row.",
            ("3", 24, 3, 3, None),
        ),
        ("Dogs: 3 mg/kg once daily, for a maximum of 3 days.", ("3", 24, None, 3, None)),
        (
            "Horses: 3 mg/kg up to a maximum dose of 700 mg per horse.",
            ("3", None, None, None, "700"),
        ),
    ],
)
def test_frequency_duration_and_maximum_are_read(text, expected):
    d, why = label_doses.read_label(label(text))
    dose, interval, low, high, most = expected
    assert why == "" and (d.dose_min, d.interval_hours) == (Decimal(dose), interval)
    assert (d.min_days, d.max_days) == (low, high)
    assert d.max_dose_mg == (Decimal(most) if most else None)


@pytest.mark.parametrize(
    "text",
    [
        "Dogs: a total daily dose of 2 mg/kg.",
        "For calves (up to 250 lb): 2 mg/kg body weight daily.",
    ],
)
def test_a_daily_total_or_a_dose_for_some_animals_is_skipped(text):
    assert label_doses.read_label(label(text))[0] is None


@pytest.mark.django_db
def test_refresh_corrects_waiting_drafts_and_never_a_reviewed_dose(monkeypatch):
    call_command("seed_reference")
    us = Country.objects.get(iso2="US")
    maker = Company.objects.create(name="Fixture Co", country=us)
    generic = Generic.objects.create(name="Fixturol")
    old, _ = label_doses.read_label(label("Dogs: 3 mg/kg."))
    doses = []
    for name in ("Waiting", "Reviewed", "Partial"):
        product = Product.objects.create(brand_name=name, generic=generic, manufacturer=maker)
        ProductRegistration.objects.create(product=product, country=us, registration_number=name)
        draft = replace(old, brand_name=name, set_id=name.lower())
        assert label_doses._store(draft) == "drafted"
        doses.append(DoseRegimen.objects.get(product=product))
    waiting, reviewed, partial = doses
    DoseRegimen.objects.filter(pk=reviewed.pk).update(review_status=ReviewStatus.VERIFIED)
    texts = {"waiting": "Dogs: 3 mg/kg every 6 hours.", "partial": "Calves (up to 9 lb) 3 mg/kg."}
    monkeypatch.setattr(
        label_doses.dm, "_get", lambda url: label(texts[url.split("/")[-1].removesuffix(".xml")])
    )
    report = label_doses.refresh_drafts()
    for d in doses:
        d.refresh_from_db()
    assert (waiting.interval_hours, waiting.review_status) == (6, ReviewStatus.PENDING_REVIEW)
    assert reviewed.interval_hours is None and reviewed.review_status == ReviewStatus.VERIFIED
    assert partial.review_status == ReviewStatus.ARCHIVED
    assert len(report["changed"]) == len(report["archived"]) == 1
    assert label_doses.refresh_drafts()["unchanged"] == 1
