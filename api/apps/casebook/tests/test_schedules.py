"""Repeating reminders and vet-approved schedules."""

import importlib
from datetime import date, timedelta

import pytest
from django.apps import apps as registry
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.casebook.models import Record
from apps.clinical.models import CareSchedule, parse_steps
from apps.core import dates
from apps.core.review import set_review_status
from apps.sources.models import SourceLink
from apps.species.models import Species

URL = "/api/v1/my/records/"
START = f"{URL}start-schedule/"
STAFF = "/api/v1/staff/care-schedules/"


@pytest.fixture(autouse=True)
def _clean(db):
    cache.clear()


def client(name="a", role=None):
    c = APIClient()
    c.user = User.objects.create_user(name, password="x", **({"role": role} if role else {}))
    c.force_login(c.user)
    return c


def test_calendar_steps():
    assert dates.add(date(2026, 1, 31), 1, "month") == date(2026, 2, 28)
    assert dates.add(date(2028, 2, 29), 1, "year") == date(2029, 2, 28)
    assert dates.add(date(2026, 11, 15), 3, "month") == date(2027, 2, 15)
    assert dates.add(date(2026, 1, 1), 2, "week") == date(2026, 1, 15)


def test_done_writes_the_next_reminder_once_and_undo_takes_it_back():
    api, today = client(), timezone.localdate()
    body = {
        "kind": "deworming", "title": "FIXTURE", "animal": "Tag 7", "remind_on": str(today),
        "repeat_every": 3, "repeat_unit": "month", "repeat_left": 1,
    }  # fmt: skip
    pk = api.post(URL, body, format="json").json()["id"]
    for _ in range(2):  # a second tap adds nothing
        assert api.patch(f"{URL}{pk}/", {"done": True}, format="json").status_code == 200
    nxt = Record.objects.get(follows=pk)
    assert (nxt.remind_on, nxt.animal, nxt.repeat_left) == (
        dates.add(today, 3, "month"),
        "Tag 7",
        0,
    )
    api.patch(f"{URL}{pk}/", {"done": False}, format="json")
    assert Record.objects.count() == 1
    api.patch(f"{URL}{pk}/", {"done": True}, format="json")
    last = Record.objects.get(follows=pk)
    api.patch(f"{URL}{last.pk}/", {"done": True}, format="json")
    assert Record.objects.count() == 2  # no repeats left


@pytest.mark.parametrize(
    "extra",
    [
        {"repeat_every": 3},
        {"repeat_unit": "week"},
        {"repeat_every": 3, "repeat_unit": "week"},  # no first date
        {"repeat_every": 3, "repeat_unit": "decade", "remind_on": "2027-01-01"},
        {"repeat_every": 5000, "repeat_unit": "year", "remind_on": "2027-01-01"},
    ],
)
def test_a_half_filled_repeat_is_refused(extra):
    assert client().post(URL, {"title": "x", **extra}, format="json").status_code == 400


def test_steps_are_checked_line_by_line():
    a, b = parse_steps("6 weeks | FIXTURE | note\n\n14 days, then every 2 weeks | Again")
    assert (a.after, a.after_unit, a.label, a.note, a.every) == (6, "week", "FIXTURE", "note", None)
    assert (b.every, b.every_unit) == (2, "week")
    for bad in (
        "",
        "soon | x",
        "6 weeks",
        "6 weeks |  ",
        "1 day, then every 0 days | x",
        "9999 years | x",
    ):
        with pytest.raises(ValidationError):
            parse_steps(bad)


def schedule(steps, status="verified", **kw):
    call_command("seed_reference")
    return CareSchedule.objects.create(
        title="FIXTURE plan", kind="vaccination", species=Species.objects.get(slug="dog"),
        steps=steps, review_status=status, **kw,
    )  # fmt: skip


def test_only_signed_off_schedules_are_shown_and_can_be_started():
    s, api = schedule("6 weeks | A", status="source_found_pending_review"), client()
    body = {"schedule": s.pk, "start_on": str(timezone.localdate())}
    assert APIClient().get("/api/v1/care-schedules/").json()["results"] == []
    assert api.post(START, body, format="json").status_code == 400
    CareSchedule.objects.update(review_status="official_regulatory")
    assert api.post(START, body, format="json").status_code == 400
    CareSchedule.objects.update(review_status="verified")
    row = APIClient().get("/api/v1/care-schedules/").json()["results"][0]
    assert row["steps"] == [{"when": "6 weeks", "label": "A", "note": ""}]
    assert api.post(START, body, format="json").json() == {"created": 1}
    assert APIClient().post(START, body, format="json").status_code in (401, 403)


def test_starting_late_skips_past_dates_and_continues_a_repeating_step():
    s = schedule("2 weeks | Past\n20 weeks | Coming\n1 day, then every 2 weeks | Again | stop")
    api, today = client(), timezone.localdate()
    start = today - timedelta(weeks=10)
    r = api.post(START, {"schedule": s.pk, "start_on": str(start), "animal": "Rex"}, format="json")
    assert r.json() == {"created": 2}
    coming, again = Record.objects.get(title="Coming"), Record.objects.get(title="Again")
    assert coming.remind_on == start + timedelta(weeks=20) and coming.animal == "Rex"
    assert again.remind_on == today + timedelta(days=1) and again.repeat_every == 2
    assert again.notes == "stop"
    far = {"schedule": s.pk, "start_on": "1900-01-01"}
    assert api.post(START, far, format="json").status_code == 400


def test_an_edited_schedule_waits_for_review_again():
    s = schedule("6 weeks | A")
    editor = client("ed", Role.EDITOR)
    r = editor.patch(
        f"{STAFF}{s.pk}/",
        {"steps": "8 weeks | A", "source_url": "https://example.org/plan"},
        format="json",
    )
    assert r.status_code == 200
    s.refresh_from_db()
    assert s.review_status == "needs_verification" and s.steps == "8 weeks | A"
    assert SourceLink.objects.filter(object_id=s.pk).count() == 1
    bad = editor.patch(f"{STAFF}{s.pk}/", {"steps": "whenever"}, format="json")
    assert bad.status_code == 400
    assert client("plain").get(STAFF).status_code == 403


def test_drafts_have_a_source_and_wait_for_a_veterinarian():
    call_command("seed_reference")
    m = importlib.import_module("apps.clinical.migrations.0004_draft_care_schedules")
    m.draft(registry, None)
    m.draft(registry, None)  # safe to repeat
    rows = CareSchedule.objects.all()
    assert rows.count() == len(m.DRAFTS)
    for s in rows:
        s.full_clean()
        assert s.review_status == "source_found_pending_review" and not s.is_public
    vet = User.objects.create_user("vet", password="x", role=Role.VET_REVIEWER)
    set_review_status(rows[0], "verified", vet)  # the linked source is accepted
    assert CareSchedule.objects.signed_off().count() == 1
