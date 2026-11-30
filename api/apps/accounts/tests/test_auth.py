import pytest
from rest_framework.test import APIClient

from apps.accounts.models import Role, User

PW = "S3cure-pass-phrase!"


@pytest.fixture
def api():
    return APIClient()


@pytest.mark.django_db
def test_register_login_me_logout(api):
    r = api.post("/api/v1/auth/register/", {"username": "a", "email": "a@x.com", "password": PW})
    assert r.status_code == 201 and r.json()["role"] == Role.REGISTERED
    assert api.get("/api/v1/auth/me/").json()["username"] == "a"
    assert api.post("/api/v1/auth/logout/").status_code == 204
    assert api.get("/api/v1/auth/me/").status_code in (401, 403)
    assert api.post("/api/v1/auth/login/", {"username": "a", "password": PW}).status_code == 200


@pytest.mark.django_db
def test_cannot_self_assign_privileged_role(api):
    r = api.post(
        "/api/v1/auth/register/",
        {"username": "b", "email": "b@x.com", "password": PW, "role": "admin"},
    )
    assert r.status_code == 400
    assert not User.objects.filter(username="b").exists()


@pytest.mark.django_db
def test_bad_login_uses_error_envelope(api):
    r = api.post("/api/v1/auth/login/", {"username": "nope", "password": "x"})
    assert r.status_code == 400 and "error" in r.json()


@pytest.mark.django_db
def test_weak_password_rejected(api):
    r = api.post("/api/v1/auth/register/", {"username": "c", "email": "c@x.com", "password": "123"})
    assert r.status_code == 400


@pytest.mark.django_db
def test_login_is_rate_limited(api):
    codes = [
        api.post("/api/v1/auth/login/", {"username": "x", "password": "y"}).status_code
        for _ in range(12)
    ]
    assert 429 in codes
    assert codes[0] == 400


@pytest.mark.django_db
def test_session_answers_200_for_everyone_and_is_never_cached(api):
    """Signed-out pages ask /auth/session (200, user null) instead of /auth/me (403), so browsers
    log no error on every page load. /auth/me stays strict."""
    r = api.get("/api/v1/auth/session/")
    assert r.status_code == 200 and r.json() == {"user": None}
    assert "no-store" in r["Cache-Control"] and "private" in r["Cache-Control"]
    assert api.get("/api/v1/auth/me/").status_code in (401, 403)

    api.post("/api/v1/auth/register/", {"username": "s", "email": "s@x.com", "password": PW})
    r = api.get("/api/v1/auth/session/")
    assert r.status_code == 200 and "no-store" in r["Cache-Control"]
    assert r.json()["user"] == api.get("/api/v1/auth/me/").json()
    assert api.post("/api/v1/auth/session/").status_code == 405


@pytest.mark.django_db
def test_weak_password_error_belongs_to_the_password_field(api):
    """Password-rule failures come back under `password`, so the form marks that field invalid
    instead of only showing a general error."""
    r = api.post(
        "/api/v1/auth/register/", {"username": "w", "email": "w@x.com", "password": "12345678"}
    )
    assert r.status_code == 400
    errors = r.json()["error"]["details"]
    assert "password" in errors and "non_field_errors" not in errors
