"""The automatic path publishes factual records and nothing clinical."""

from decimal import Decimal

import pytest
from django.core.management import call_command
from django.utils import timezone

from apps.accounts.models import User
from apps.automation import autopilot, bulk
from apps.automation.models import DataSource
from apps.clinical.models import DoseRegimen, Route
from apps.core.models import ReviewStatus
from apps.countries.models import Country
from apps.ingestion import services as ingest
from apps.pharma.models import Generic, Product, ProductRegistration
from apps.sources.models import Source, SourceLink
from apps.species.models import Species
from apps.units.models import Unit

HIDDEN, PUBLIC = ReviewStatus.IMPORTED_UNVERIFIED, ReviewStatus.OFFICIAL_REGULATORY


@pytest.fixture
def world(db):
    call_command("seed_reference")
    admin = User.objects.create_user("boss", password="x", role="admin")
    batch = ingest.stage_batch(
        user=admin,
        country=Country.objects.get(iso2="CA"),
        source_data={"title": "Fictional", "publisher": "Test", "license_note": "Fictional data"},
        csv_text="brand_name,generic_name,manufacturer,registration_number\n"
        "Fixture-1,Fixturol,Fixture Pharma,F-1\n",
    )
    ingest.approve_clean(batch, admin)
    source = DataSource.objects.filter(slug="ca-health-canada-dpd").first()
    ProductRegistration.objects.update(data_source=source)
    return admin, source


def dose(status=ReviewStatus.PENDING_REVIEW):
    d = DoseRegimen.objects.create(
        generic=Generic.objects.get(name="Fixturol"),
        species=Species.objects.get(slug="dog"),
        route=Route.objects.get_or_create(code="PO", defaults={"name": "Oral"})[0],
        dose_min=Decimal(1),
        dose_max=Decimal(1),
        dose_unit=Unit.objects.get(code="mg/kg"),
        review_status=status,
    )
    src = Source.objects.create(source_type="product_label", title="Fixture", publisher="Test")
    SourceLink.objects.create(source=src, target=d)
    return d


def test_nothing_is_published_before_the_owner_accepts_the_terms(world):
    assert autopilot.run()["published"] == {}
    assert Product.objects.get().review_status == HIDDEN


def test_accepted_source_goes_live_and_clinical_records_wait(world):
    _, source = world
    d = dose()
    DataSource.objects.filter(pk=source.pk).update(
        import_enabled=True, terms_confirmed_at=timezone.now()
    )
    result = autopilot.run()
    assert result["published"]["product"] == 1 and result["waiting_for_vet"] == 1
    assert Product.objects.get().review_status == PUBLIC
    d.refresh_from_db()
    assert d.review_status == ReviewStatus.PENDING_REVIEW
    source.refresh_from_db()
    assert source.auto_publish and autopilot.run()["published"] == {}


def test_held_source_is_reported_not_published(world):
    _, source = world
    DataSource.objects.filter(pk=source.pk).update(
        import_enabled=True, terms_confirmed_at=timezone.now(), held_reason="file shrank"
    )
    assert "file shrank" in autopilot.run()["waiting_for_admin"][0]
    assert Product.objects.get().review_status == HIDDEN


def test_bulk_status_change_keeps_the_single_record_rules(world):
    admin, _ = world
    editor = User.objects.create_user("ed", password="x", role="editor")
    d, p = dose(), Product.objects.get()
    targets = [("clinical.doseregimen", d.pk), ("pharma.product", p.pk)]
    # an official listing is a statement about regulator data, never about a dose
    assert bulk.preview("set_listed", targets, admin)["targets"] == [("pharma.product", p.pk)]
    assert bulk.preview("set_approved", targets, editor)["eligible"] == 0
    assert bulk.preview("set_approved", targets, admin)["eligible"] == 2
    bulk.step(bulk.start("set_approved", targets[:1], admin, reason="Checked against the label"))
    d.refresh_from_db()
    assert d.review_status == ReviewStatus.VERIFIED and d.reviewed_by == admin
    bulk.step(bulk.start("set_retired", targets[1:], admin, reason="Wrong"))
    p.refresh_from_db()
    assert p.review_status == ReviewStatus.DEPRECATED
