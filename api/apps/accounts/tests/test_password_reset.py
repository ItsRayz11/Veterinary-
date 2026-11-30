import re

import pytest
from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from rest_framework.exceptions import Throttled
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.core.models import AuditLog

PW = "S3cure-pass-phrase!"
NEW_PW = "An0ther-long-phrase!"
URL = "/api/v1/auth/password-reset/"
CONFIRM = "/api/v1/auth/password-reset/confirm/"

pytestmark = pytest.mark.django_db

ENABLED = override_settings(
    PASSWORD_RESET_ENABLED=True,
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    WEB_ORIGIN="https://vetsphere.xyz",
    PASSWORD_RESET_MIN_SECONDS=0,
)


@pytest.fixture(autouse=True)
def _clear_throttles():
    cache.clear()


@pytest.fixture
def user():
    return User.objects.create_user("vet1", email="vet1@example.com", password=PW)


def _link_parts():
    body = mail.outbox[-1].body
    m = re.search(r"https://vetsphere\.xyz/reset-password\?uid=([\w-]+)&token=([\w-]+)", body)
    assert m, body
    return m.group(1), m.group(2)


def test_not_offered_until_email_is_configured():
    api = APIClient()
    assert api.get(URL).json() == {"available": False}
    assert api.post(URL, {"email": "a@x.com"}, format="json").status_code == 404


@ENABLED
def test_same_answer_for_known_and_unknown_email(user):
    api = APIClient()
    assert api.get(URL).json() == {"available": True}
    known = api.post(URL, {"email": "VET1@example.com"}, format="json")
    unknown = api.post(URL, {"email": "nobody@example.com"}, format="json")
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert len(mail.outbox) == 1 and mail.outbox[0].to == ["vet1@example.com"]


@ENABLED
@override_settings(ALLOWED_HOSTS=["*"])  # even if a forged Host got past ALLOWED_HOSTS
def test_link_uses_the_configured_origin_not_the_request_host(user):
    APIClient().post(URL, {"email": "vet1@example.com"}, format="json", HTTP_HOST="evil.example")
    assert "evil.example" not in mail.outbox[-1].body
    _link_parts()


@ENABLED
def test_reset_sets_password_once_and_is_audited(user):
    api = APIClient()
    api.post(URL, {"email": "vet1@example.com"}, format="json")
    uid, token = _link_parts()

    weak = api.post(CONFIRM, {"uid": uid, "token": token, "password": "12345678"}, format="json")
    assert weak.status_code == 400 and "password" in weak.json()["error"]["details"]

    ok = api.post(CONFIRM, {"uid": uid, "token": token, "password": NEW_PW}, format="json")
    assert ok.status_code == 200
    user.refresh_from_db()
    assert user.check_password(NEW_PW)
    assert AuditLog.objects.filter(action="password_reset", object_id=str(user.pk)).exists()
    # Not signed in by the reset: the normal sign-in (and any second factor) still applies.
    assert api.get("/api/v1/auth/session/").json() == {"user": None}

    again = api.post(CONFIRM, {"uid": uid, "token": token, "password": PW}, format="json")
    assert again.status_code == 400 and "token" in again.json()["error"]["details"]


@ENABLED
def test_bad_or_tampered_links_are_refused(user):
    api = APIClient()
    api.post(URL, {"email": "vet1@example.com"}, format="json")
    uid, token = _link_parts()
    for body in (
        {"uid": uid, "token": token[:-2] + "xx", "password": NEW_PW},
        {"uid": "bm9wZQ", "token": token, "password": NEW_PW},
        {"uid": "!!", "token": token, "password": NEW_PW},
    ):
        r = api.post(CONFIRM, body, format="json")
        assert r.status_code == 400 and "token" in r.json()["error"]["details"], body
    user.refresh_from_db()
    assert user.check_password(PW)


@ENABLED
def test_accounts_without_a_usable_password_get_no_email():
    bot = User.objects.create_user("bot1", email="bot@example.com")
    bot.set_unusable_password()
    bot.save()
    r = APIClient().post(URL, {"email": "bot@example.com"}, format="json")
    assert r.status_code == 202 and mail.outbox == []


@ENABLED
def test_requests_are_rate_limited(user):
    api = APIClient()
    codes = [api.post(URL, {"email": "x@example.com"}, format="json").status_code for _ in range(8)]
    assert 429 in codes


@ENABLED
def test_reset_unlocks_a_locked_account(user):
    """The lock message tells people to reset their password: that must actually unlock them."""
    from apps.accounts import lockout

    api = APIClient()
    for _ in range(8):
        api.post("/api/v1/auth/login/", {"username": "vet1", "password": "wrong-pass-1"})
    with pytest.raises(Throttled):
        lockout.check("vet1")
    api.post(URL, {"email": "vet1@example.com"}, format="json")
    uid, token = _link_parts()
    api.post(CONFIRM, {"uid": uid, "token": token, "password": NEW_PW}, format="json")
    lockout.check("vet1")  # no longer locked


@ENABLED
def test_confirm_has_its_own_budget(user):
    """Rejected weak passwords must not use up the budget for sending emails, or the reverse."""
    api = APIClient()
    api.post(URL, {"email": "vet1@example.com"}, format="json")
    uid, token = _link_parts()
    for _ in range(6):
        api.post(CONFIRM, {"uid": uid, "token": token, "password": "12345678"}, format="json")
    ok = api.post(CONFIRM, {"uid": uid, "token": token, "password": NEW_PW}, format="json")
    assert ok.status_code == 200


@ENABLED
@override_settings(PASSWORD_RESET_MIN_SECONDS=0.3)
def test_known_and_unknown_emails_take_the_same_minimum_time(user):
    import time

    api = APIClient()
    for email in ("vet1@example.com", "nobody@example.com"):
        t = time.monotonic()
        api.post(URL, {"email": email}, format="json")
        assert time.monotonic() - t >= 0.3, email
