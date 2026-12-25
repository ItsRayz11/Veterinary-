"""Private records and reminders."""

from datetime import timedelta

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.casebook import views
from apps.casebook.models import Record
from apps.push import service as push

URL = "/api/v1/my/records/"


@pytest.fixture(autouse=True)
def _clean(db):
    cache.clear()


def client(name):
    c = APIClient()
    c.user = User.objects.create_user(name, password="x")
    c.force_login(c.user)
    return c


def test_records_need_an_account():
    assert APIClient().get(URL).status_code in (401, 403)
    assert APIClient().post(URL, {"title": "x"}, format="json").status_code in (401, 403)


def test_a_record_is_saved_listed_changed_and_deleted():
    api = client("a")
    body = {"kind": "dose", "title": "FIXTURE dose", "details": [["Volume", "2 mL"]]}
    pk = api.post(URL, body, format="json").json()["id"]
    assert api.get(URL).json()["results"][0]["details"] == [["Volume", "2 mL"]]
    assert api.patch(f"{URL}{pk}/", {"done": True}, format="json").json()["done_at"]
    assert api.delete(f"{URL}{pk}/").status_code == 204
    assert api.get(URL).json()["results"] == []


def test_another_account_cannot_see_or_touch_a_record():
    a, b = client("a"), client("b")
    pk = a.post(URL, {"title": "private"}, format="json").json()["id"]
    assert b.get(URL).json()["results"] == []
    assert b.patch(f"{URL}{pk}/", {"title": "x"}, format="json").status_code == 404
    assert b.delete(f"{URL}{pk}/").status_code == 404
    assert Record.objects.get(pk=pk).title == "private"


@pytest.mark.parametrize("details", ["text", [["a"]], [["a", 1]], [["a", "b"]] * 21, {"a": "b"}])
def test_details_are_bounded(details):
    r = client("a").post(URL, {"title": "x", "details": details}, format="json")
    assert r.status_code == 400


def test_reminders_are_sent_once_without_content_and_again_for_a_new_date(monkeypatch):
    api = client("a")
    today = timezone.localdate()
    pk = api.post(URL, {"title": "Secret", "remind_on": str(today)}, format="json").json()["id"]
    later = str(today + timedelta(days=9))
    api.post(URL, {"title": "Later", "remind_on": later}, format="json")
    sent = []
    monkeypatch.setattr(push, "enabled", lambda: True)
    monkeypatch.setattr(push, "notify", lambda *a: sent.append(a) or 1)
    views.send_reminders()
    views.send_reminders()
    assert len(sent) == 1 and "Secret" not in str(sent) and "1 reminder is" in sent[0][2]
    assert api.get(URL).json()["due"] == 1
    api.patch(f"{URL}{pk}/", {"remind_on": str(today - timedelta(days=1))}, format="json")
    views.send_reminders()
    assert len(sent) == 2


def test_a_reminder_is_kept_when_no_device_received_it(monkeypatch):
    api = client("a")
    api.post(URL, {"title": "x", "remind_on": str(timezone.localdate())}, format="json")
    assert "skipped" in views.send_reminders()
    monkeypatch.setattr(push, "enabled", lambda: True)
    monkeypatch.setattr(push, "notify", lambda *a: 0)
    views.send_reminders()
    assert Record.objects.get().reminded_at is None
