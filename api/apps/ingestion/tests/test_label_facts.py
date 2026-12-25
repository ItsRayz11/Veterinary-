"""Label pictures show at once; withdrawal wording is copied exactly and waits for a vet."""

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.clinical.models import WithdrawalStatement
from apps.companies.models import Company
from apps.core.models import ReviewStatus
from apps.countries.models import Country
from apps.ingestion import label_facts as lf
from apps.pharma.models import Generic, Product, ProductLabel, ProductRegistration
from apps.sources.models import has_usable_source


def label(sections="", name="Fixtubrand"):
    return f"""<document xmlns="urn:hl7-org:v3"><code code="50578-4"/><setId root="set-1"/>
    <author><assignedEntity><representedOrganization><name>Fixture Co</name>
    </representedOrganization></assignedEntity></author>
    <component><section><subject><manufacturedProduct><manufacturedProduct><name>{name}</name>
    <ingredient classCode="ACTIB"><ingredientSubstance><name>FIXTUROL</name></ingredientSubstance>
    </ingredient></manufacturedProduct><subjectOf><approval><id extension="NADA000000"/>
    <code displayName="NADA"/></approval></subjectOf></manufacturedProduct></subject></section>
    {sections}</component></document>""".encode()


PHOTOS = """
<section><code code="51945-4"/><text><renderMultiMedia referencedObject="A"/></text>
<component><observationMedia ID="A"><value><reference value="front 1.jpg"/></value>
</observationMedia></component></section>
<section><code code="34089-3"/><text><renderMultiMedia referencedObject="B"/></text>
<component><observationMedia ID="B"><value><reference value="molecule.jpg"/></value>
</observationMedia></component></section>"""
NESTED = """<section><code code="53412-3"/><title>WARNINGS</title>
<component><section><title>WITHDRAWAL PERIODS:</title><text>Fixture swine must not be slaughtered
for human consumption within 12 days of the last treatment.</text></section></component>
<component><section><title>USER SAFETY</title><text>Wash hands.</text></section></component>
</section>"""
LOOSE = """<section><code code="34068-7"/><text>Give with food. Milk taken within 9 hours must
not be used for food. Store cool.</text></section>"""


def test_only_package_pictures_are_used():
    photos = lf.read_us(label(PHOTOS)).photos
    assert len(photos) == 1 and photos[0].endswith("setid=set-1&name=front+1.jpg")


def test_nested_residue_wording_is_read_without_the_user_safety_text():
    assert lf.read_us(label(NESTED + LOOSE)).withdrawal == (
        "WITHDRAWAL PERIODS: Fixture swine must not be slaughtered for human consumption "
        "within 12 days of the last treatment."
    )


def test_other_sections_are_used_only_without_a_residue_section():
    text = lf.read_us(label(LOOSE)).withdrawal
    assert text == "Milk taken within 9 hours must not be used for food."
    assert lf.read_us(label()).withdrawal == ""


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        (
            "4.10 Overdose None. 4.11 Withdrawal period(s) Cattle (meat): 28 days. "
            "5. PHARMACOLOGICAL PROPERTIES x",
            "Cattle (meat): 28 days.",
        ),
        ("3.12 Withdrawal periods Zero days. 4. PHARMACOLOGICAL INFORMATION", "Zero days."),
        (
            "4.11 Withdrawal period Not applicable. 4. <PHARMACOLOGICAL> INFORMATION",
            "Not applicable.",
        ),
        (
            "3.12 Withdrawal period Milk: Zero hours Amended pages: May 2025 4. IMMUNOLOGICAL",
            "Milk: Zero hours",
        ),
        ("Nothing about it here.", ""),
        # Two such sections (a document for two strengths): unclear, so nothing.
        ("4.11 Withdrawal period 3 days. 5. PHARMACOLOGICAL " * 2, ""),
    ],
)
def test_uk_section(text, expected):
    assert lf.spc_withdrawal(text) == expected


@pytest.fixture
def product(db):
    call_command("seed_reference")
    us = Country.objects.get(iso2="US")
    maker = Company.objects.create(name="Fixture Co", slug="fixture-co", country=us)
    generic = Generic.objects.create(name="Fixturol", slug="fixturol")
    p = Product.objects.create(
        brand_name="Fixtubrand", slug="fixtubrand", generic=generic, manufacturer=maker
    )
    ProductRegistration.objects.create(product=p, country=us, registration_number="1")
    for row in (maker, generic, p):
        type(row).objects.filter(pk=row.pk).update(review_status=ReviewStatus.OFFICIAL_REGULATORY)
    return p


def detail(product):
    return APIClient().get(f"/api/v1/products/{product.slug}/").json()


def test_wording_waits_for_review_and_changed_wording_returns_to_it(product, settings):
    settings.SHOW_UNVERIFIED_IMPORTS = True
    us = Country.objects.get(iso2="US")
    facts = lf.Facts("https://example.org/l", "Do not milk for 9 hours.", ("https://e.org/a.jpg",))
    assert lf.store(product, us, facts, "Publisher").startswith("new")
    shown = detail(product)
    assert shown["labels"][0]["photos"] == ["https://e.org/a.jpg"]
    assert shown["withdrawal_statements"] == []

    row = WithdrawalStatement.objects.get()
    assert has_usable_source(row)
    WithdrawalStatement.objects.update(review_status=ReviewStatus.OFFICIAL_REGULATORY)
    assert detail(product)["withdrawal_statements"][0]["text"] == "Do not milk for 9 hours."
    assert lf.store(product, us, facts, "Publisher") == "unchanged"
    assert detail(product)["withdrawal_statements"]

    lf.store(product, us, lf.Facts(facts.url, "Do not milk for 10 hours."), "Publisher")
    assert detail(product)["withdrawal_statements"] == []
    WithdrawalStatement.objects.update(review_status=ReviewStatus.OFFICIAL_REGULATORY)
    lf.store(product, us, lf.Facts(facts.url), "Publisher")  # the label no longer says it
    assert detail(product)["withdrawal_statements"] == []


def test_two_labels_that_disagree_give_no_wording(product, monkeypatch):
    names = (("Fixtubrand", "Fixture Co"),)
    rows = [
        lf.Facts("https://e.org/1", "Three fixture days.", (), names),
        lf.Facts("https://e.org/2", "Four fixture days.", ("https://e.org/p.jpg",), names),
    ]
    monkeypatch.setattr(lf, "us_labels", lambda: iter(rows))
    # The job reconnects between transactions; here that would close the test's own transaction.
    monkeypatch.setattr(lf, "close_old_connections", lambda: None)
    lf.run_us()
    assert not WithdrawalStatement.objects.exists()
    assert ProductLabel.objects.get().photos == ["https://e.org/p.jpg"]
