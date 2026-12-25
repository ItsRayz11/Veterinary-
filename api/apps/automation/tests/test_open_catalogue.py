"""`open_catalogue` lists official product facts for a country, and nothing clinical."""

import pytest
from django.contrib.contenttypes.models import ContentType
from django.core.management import CommandError, call_command
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.automation import datasources
from apps.automation.models import DataSource
from apps.companies.models import Company
from apps.core.models import ReviewStatus
from apps.countries.models import Country
from apps.ingestion.adapters import common
from apps.pharma.models import Generic, ListingKind, Product
from apps.sources.models import Source, SourceLink

pytestmark = pytest.mark.django_db
HIDDEN = ReviewStatus.IMPORTED_UNVERIFIED


@pytest.fixture
def admin(db):
    call_command("seed_reference")
    return User.objects.create_user("owner", password="x", role=Role.ADMIN)


def application(iso2="PK"):
    company = Company.objects.create(
        name=f"Co {iso2}", country=Country.objects.get(iso2=iso2), review_status=HIDDEN
    )
    generic = Generic.objects.create(name=f"Testicillin {iso2}", review_status=HIDDEN)
    product = Product.objects.create(
        brand_name=f"Testo {iso2}",
        generic=generic,
        manufacturer=company,
        review_status=HIDDEN,
        listing_kind=ListingKind.APPLICATION,
    )
    source = Source.objects.create(source_type="regulatory", title="L", url="https://example.org")
    SourceLink.objects.create(
        source=source, content_type=ContentType.objects.get_for_model(Product), object_id=product.pk
    )
    return product


def test_applications_are_listed_under_their_country_and_stay_applications(admin):
    product, other = application("PK"), application("IN")
    call_command("open_catalogue", "PK", "--confirm-terms")
    api = APIClient()
    page = api.get("/api/v1/countries/PK/").json()
    assert [p["slug"] for p in page["products"]] == [product.slug]
    detail = api.get(f"/api/v1/products/{product.slug}/").json()
    assert detail["listing_kind"] == "application" and detail["status"]["indexable"] is False
    rows = {c["iso2"]: c for c in api.get("/api/v1/countries/").json()}
    assert (rows["PK"]["applications"], rows["PK"]["registrations"]) == (1, 0)
    assert rows["IN"]["applications"] == 0
    other.refresh_from_db()
    assert other.review_status == HIDDEN


def test_a_source_goes_from_untouched_to_live(admin, monkeypatch):
    row = {
        "brand_name": "Mapletest",
        "generic_name": "Testamycin",
        "manufacturer": "Maple Vet Inc.",
        "registration_number": "00000001",
        "registration_status": "registered",
    }
    monkeypatch.setitem(
        datasources.IMPORTERS,
        "ca-dpd",
        datasources.Importer("t", "CA", lambda _b: common.Cleaned([row], {"rows": 1})),
    )
    monkeypatch.setattr(datasources.safe_http, "allowed_by_robots", lambda *a, **k: True)
    monkeypatch.setattr(datasources, "_download", lambda *a: (200, b"x", {}))
    for _ in range(2):  # a second run changes nothing
        call_command("open_catalogue", "ca-health-canada-dpd", "--confirm-terms")
    source = DataSource.objects.get(slug="ca-health-canada-dpd")
    assert source.publication_state == "auto_publishing"
    assert source.terms_confirmed_by == admin
    products = APIClient().get("/api/v1/countries/CA/").json()["products"]
    assert [p["brand_name"] for p in products] == ["Mapletest"]


def test_terms_must_be_confirmed(admin):
    with pytest.raises(CommandError, match="terms"):
        call_command("open_catalogue", "PK")
