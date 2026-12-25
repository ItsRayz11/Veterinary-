import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.companies.models import Company
from apps.core.models import ReviewStatus
from apps.countries.coverage import coverage_report
from apps.countries.models import Country
from apps.pharma.models import Generic, Product, ProductRegistration
from apps.sources.models import Source, SourceLink

pytestmark = pytest.mark.django_db


@pytest.fixture
def gb_product():
    call_command("seed_reference")
    gb = Country.objects.get(iso2="GB")
    company = Company.objects.create(
        name="Example Pharma", country=gb, review_status=ReviewStatus.OFFICIAL_REGULATORY
    )
    generic = Generic.objects.create(
        name="Albendazole", review_status=ReviewStatus.OFFICIAL_REGULATORY
    )
    product = Product.objects.create(
        brand_name="Albex",
        generic=generic,
        manufacturer=company,
        review_status=ReviewStatus.OFFICIAL_REGULATORY,
    )
    reg = ProductRegistration.objects.create(
        product=product,
        country=gb,
        registration_number="R1",
        status="registered",
        review_status=ReviewStatus.OFFICIAL_REGULATORY,
        last_checked_at=timezone.now(),
    )
    return gb, product, reg


def _flags(client):
    data = client.get("/api/v1/products/").json()
    data = data["results"] if isinstance(data, dict) else data
    return {p["slug"]: p["unverified"] for p in data}


def row(iso2="GB"):
    return next(r for r in coverage_report() if r["iso2"] == iso2)


def test_small_country_is_not_indexable_and_says_why(gb_product):
    r = row()
    assert r["registrations"] == 1 and r["indexable"] is False
    assert "1 of 300 official records needed" in r["blockers"][0]


def test_thresholds_are_data_per_country(gb_product):
    gb, _, reg = gb_product
    gb.index_min_registrations = 1
    gb.save()
    assert row()["indexable"] is False  # registration has no feed source yet
    assert "sourced" in row()["blockers"][0]
    from apps.automation.models import DataSource

    reg.data_source = DataSource.objects.get(slug="uk-vmd-pid")
    reg.save()
    assert row()["indexable"] is True
    gb.index_mode = Country.IndexMode.NEVER
    gb.save()
    assert row()["indexable"] is False


def test_sitemap_flags_follow_country_coverage(gb_product):
    gb, product, reg = gb_product
    client = APIClient()
    flags = _flags(client)
    assert flags[product.slug] is True  # official listing in a country not ready: keep out
    gb.index_mode = Country.IndexMode.ALWAYS
    gb.save()
    cache.clear()
    flags = _flags(client)
    assert flags[product.slug] is False
    detail = client.get(f"/api/v1/products/{product.slug}/").json()
    assert detail["status"]["indexable"] is True


def test_clinically_reviewed_records_stay_indexable(gb_product):
    _, product, _ = gb_product
    Product.objects.filter(pk=product.pk).update(review_status=ReviewStatus.VERIFIED)
    detail = APIClient().get(f"/api/v1/products/{product.slug}/").json()
    assert detail["status"]["indexable"] is True


def test_countries_endpoint_and_staff_report(gb_product):
    client = APIClient()
    gb = next(c for c in client.get("/api/v1/countries/").json() if c["iso2"] == "GB")
    assert gb["indexable"] is False and gb["registrations"] == 1
    assert client.get("/api/v1/countries/GB/").json()["coverage"]["blockers"]


def test_official_generic_without_clinical_content_is_not_indexed(gb_product):
    """A generic page that only repeats a regulator listing (no overview, no reviewed dose or
    safety note) stays out of search engines even in a ready country; its product pages, which
    carry the registration details, are still indexed."""
    from apps.clinical.models import ClinicalNote

    gb, product, _ = gb_product
    gb.index_mode = Country.IndexMode.ALWAYS
    gb.save()
    cache.clear()
    client = APIClient()
    generic = product.generic
    url = f"/api/v1/generics/{generic.slug}/"

    assert client.get(url).json()["status"]["indexable"] is False
    listed = client.get("/api/v1/generics/").json()["results"]
    assert next(g for g in listed if g["slug"] == generic.slug)["unverified"] is True
    assert client.get(f"/api/v1/products/{product.slug}/").json()["status"]["indexable"] is True

    note = ClinicalNote.objects.create(
        generic=generic,
        kind="warning",
        text="Example warning",
        review_status=ReviewStatus.IMPORTED_UNVERIFIED,
    )
    assert client.get(url).json()["status"]["indexable"] is False  # unreviewed note: not content
    ClinicalNote.objects.filter(pk=note.pk).update(review_status=ReviewStatus.VERIFIED)
    assert client.get(url).json()["status"]["indexable"] is True

    ClinicalNote.objects.filter(pk=note.pk).update(
        is_development_data=True, review_status=ReviewStatus.OFFICIAL_REGULATORY
    )
    assert client.get(url).json()["status"]["indexable"] is False  # dev data never counts

    ClinicalNote.objects.all().delete()
    Generic.objects.filter(pk=generic.pk).update(mechanism="Reviewed mechanism text.")
    assert client.get(url).json()["status"]["indexable"] is True  # shown as the Overview too
    Generic.objects.filter(pk=generic.pk).update(
        mechanism="", description="Reviewed overview text."
    )
    assert client.get(url).json()["status"]["indexable"] is True

    Generic.objects.filter(pk=generic.pk).update(
        description="", review_status=ReviewStatus.VERIFIED
    )
    assert client.get(url).json()["status"]["indexable"] is True  # signed off: always indexed


def test_product_specific_dose_does_not_make_the_drug_page_indexable(gb_product):
    """The drug page shows only generic-level doses; a dose tied to one product is shown on that
    product's page, so it must not count as content for the generic."""
    from decimal import Decimal

    from apps.clinical.models import DoseRegimen, Route
    from apps.species.models import Species
    from apps.units.models import Unit

    gb, product, _ = gb_product
    gb.index_mode = Country.IndexMode.ALWAYS
    gb.save()
    cache.clear()
    fields = dict(
        generic=product.generic,
        species=Species.objects.get(slug="cattle"),
        route=Route.objects.create(code="PO", name="Oral"),
        dose_unit=Unit.objects.get(code="mg/kg"),
        dose_min=Decimal("1"),
        dose_max=Decimal("2"),
        review_status=ReviewStatus.OFFICIAL_REGULATORY,
    )
    dose = DoseRegimen.objects.create(product=product, **fields)
    url = f"/api/v1/generics/{product.generic.slug}/"
    assert APIClient().get(url).json()["status"]["indexable"] is False
    DoseRegimen.objects.filter(pk=dose.pk).update(product=None)
    assert APIClient().get(url).json()["status"]["indexable"] is True


def test_published_applications_count_and_become_indexable(gb_product):
    gb, product, reg = gb_product
    reg.delete()
    Product.objects.filter(pk=product.pk).update(listing_kind="application")
    Country.objects.filter(pk=gb.pk).update(index_min_registrations=1)
    cache.clear()
    assert (row()["applications"], row()["registrations"], row()["indexable"]) == (1, 0, False)
    source = Source.objects.create(title="FIXTURE list", publisher="Test", source_type="regulatory")
    SourceLink.objects.create(source=source, target=product)
    cache.clear()
    assert row()["indexable"] is True  # now traceable to its published list
    assert _flags(APIClient())[product.slug] is False
    Product.objects.filter(pk=product.pk).update(review_status=ReviewStatus.IMPORTED_UNVERIFIED)
    cache.clear()
    assert row()["indexable"] is False
