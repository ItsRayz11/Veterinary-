import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.education.models import PastPaper
from apps.education.past_papers import load_past_papers

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def reference(db):
    call_command("seed_reference")


def test_papers_are_added_once_and_staff_edits_stay():
    assert load_past_papers() == 32
    row = PastPaper.objects.first()
    row.is_published = False
    row.save()
    assert load_past_papers() == 0
    row.refresh_from_db()
    assert not row.is_published
    for paper in PastPaper.objects.all():
        paper.full_clean()


def test_they_are_listed_publicly():
    load_past_papers()
    data = APIClient().get("/api/v1/study/past-papers/").json()
    rows = data["results"] if isinstance(data, dict) else data
    assert rows and str(rows[0]).count("https://www.upsc.gov.in/uploads/")
