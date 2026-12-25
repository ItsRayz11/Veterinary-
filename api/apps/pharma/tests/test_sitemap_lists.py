"""The sitemap reads the slug lists in large pages, so no product is left out."""

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.pharma.models import Generic


@pytest.mark.django_db
@pytest.mark.parametrize("name", ["products", "companies", "generics"])
def test_slug_lists_take_a_page_size(name):
    call_command("seed_dev_catalog")
    Generic.objects.create(name="FIXTURE second", is_development_data=True)
    get = APIClient().get
    everything = get(f"/api/v1/{name}/").json()
    small = get(f"/api/v1/{name}/?page_size=1").json()
    assert everything["count"] > 1 and len(small["results"]) == 1
    assert "page_size=1" in small["next"]  # the following pages keep the size
    assert get(f"/api/v1/{name}/?page_size=1000").json()["next"] is None
