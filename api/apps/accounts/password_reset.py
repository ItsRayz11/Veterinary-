"""Password reset by email.

Safety properties (see tests/test_password_reset.py):
- The request answers the same for known and unknown emails, so it reveals no accounts.
- Links point at settings.WEB_ORIGIN, never at the request's Host header.
- Tokens are Django's: they expire (PASSWORD_RESET_TIMEOUT) and stop working once the password
  changes, so each link works once. Changing the password also ends the account's other sessions.
- The reset does not sign the user in: the normal sign-in, and any second factor, still applies.
- Accounts without a usable password (for example the feed bot) and inactive ones get no email.
- Not offered until an email provider is configured (PASSWORD_RESET_ENABLED); until then a request
  answers 404.
"""

import logging
import threading
import time

from django.conf import settings
from django.contrib.auth import password_validation
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle

from apps.core.models import AuditLog
from apps.core.schema import untyped_schema
from apps.core.throttling import ClientIPMixin

from . import lockout
from .models import User

log = logging.getLogger(__name__)

SENT = {"detail": "If an account uses that email, a reset link is on its way. It works for 1 hour."}
BAD_LINK = "This reset link is invalid, already used or expired. Ask for a new one."


class ResetThrottle(ClientIPMixin, SimpleRateThrottle):
    """Per-IP limit on reset emails and link checks (rate 'password_reset' in settings)."""

    scope = "password_reset"

    def allow_request(self, request, view):
        # The availability check runs on every sign-in page load; only sends and confirms count.
        if request.method == "GET":
            return True
        return super().allow_request(request, view)

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class ConfirmThrottle(ResetThrottle):
    """Separate, larger budget: rejected weak passwords must not block sending, or the reverse."""

    scope = "password_reset_confirm"


class RequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class ConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField(max_length=64)
    token = serializers.CharField(max_length=128)
    password = serializers.CharField(write_only=True, max_length=256)

    def validate(self, attrs):
        user = None
        try:
            pk = force_str(urlsafe_base64_decode(attrs["uid"]))
            user = User.objects.filter(pk=int(pk), is_active=True).first()
        except (ValueError, TypeError, OverflowError):
            user = None
        if user is None or not default_token_generator.check_token(user, attrs["token"]):
            raise serializers.ValidationError({"token": [BAD_LINK]})
        try:
            password_validation.validate_password(attrs["password"], user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": list(exc.messages)}) from exc
        attrs["user"] = user
        return attrs


def _link(user: User) -> str:
    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    return f"{settings.WEB_ORIGIN}/reset-password?uid={uid}&token={token}"


def _send(user: User) -> None:
    body = (
        f"Hello {user.username},\n\n"
        "Someone asked to reset the password for your VetSphere account. To choose a new one, "
        "open this link within 1 hour:\n\n"
        f"{_link(user)}\n\n"
        "If you did not ask for this, ignore this email: your password stays the same.\n"
    )
    try:
        send_mail("Reset your VetSphere password", body, None, [user.email])
    except Exception:  # never reveal delivery problems to the requester
        log.exception("password reset email failed for user %s", user.pk)


@untyped_schema
@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@throttle_classes([ResetThrottle])
def request_reset(request):
    if request.method == "GET":
        return Response({"available": bool(settings.PASSWORD_RESET_ENABLED)})
    if not settings.PASSWORD_RESET_ENABLED:
        return Response(
            {"detail": "Password reset by email is not available yet."},
            status=status.HTTP_404_NOT_FOUND,  # a switched-off feature, not a server fault
        )
    started = time.monotonic()
    s = RequestSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    budget = float(settings.PASSWORD_RESET_MIN_SECONDS)
    senders = [
        threading.Thread(target=_send, args=(user,), daemon=True)
        for user in User.objects.filter(email__iexact=s.validated_data["email"], is_active=True)
        if user.has_usable_password()
    ]
    for t in senders:
        t.start()
    # Known and unknown emails answer after the same minimum time, so timing reveals nothing.
    for t in senders:
        t.join(timeout=max(budget - (time.monotonic() - started), 0) if budget else None)
    remaining = budget - (time.monotonic() - started)
    if remaining > 0:
        time.sleep(remaining)
    return Response(SENT, status=status.HTTP_202_ACCEPTED)


@untyped_schema
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([ConfirmThrottle])
def confirm_reset(request):
    s = ConfirmSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    user = s.validated_data["user"]
    user.set_password(s.validated_data["password"])
    user.save(update_fields=["password"])
    lockout.clear(user.username)  # a fresh password clears failed sign-ins and any lock
    AuditLog.objects.create(
        actor=user, action="password_reset", object_type="accounts.User", object_id=str(user.pk)
    )
    return Response({"detail": "Password changed. Sign in with your new password."})
