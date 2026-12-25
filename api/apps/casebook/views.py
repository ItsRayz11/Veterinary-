"""A user's own records. Every query starts from `request.user`, so an id from another account is
simply not found."""

from django.db.models import F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.core.schema import untyped_schema
from apps.core.throttling import UserThrottle
from apps.species.models import Species

from .models import Record

MAX_RECORDS = 2000
MAX_DETAILS = 20
PAGE_SIZE = 30


class RecordThrottle(UserThrottle):
    scope = "records"


class RecordSerializer(serializers.ModelSerializer):
    species = serializers.SlugRelatedField(
        slug_field="slug", queryset=Species.objects.all(), allow_null=True, required=False
    )
    species_name = serializers.CharField(source="species.name", default=None, read_only=True)
    done = serializers.BooleanField(required=False, write_only=True)

    class Meta:
        model = Record
        fields = (
            "id",
            "kind",
            "title",
            "animal",
            "species",
            "species_name",
            "age",
            "weight",
            "details",
            "notes",
            "remind_on",
            "done",
            "done_at",
            "created_at",
        )
        read_only_fields = ("done_at", "created_at")

    def validate_details(self, value):
        ok = (
            isinstance(value, list)
            and len(value) <= MAX_DETAILS
            and all(
                isinstance(row, list)
                and len(row) == 2
                and all(isinstance(cell, str) and len(cell) <= 300 for cell in row)
                for row in value
            )
        )
        if not ok:
            raise serializers.ValidationError("Details must be a short list of label and value.")
        return value

    def _done(self, data):
        if "done" in data:
            data["done_at"] = timezone.now() if data.pop("done") else None
        return data

    def create(self, data):
        return super().create(self._done(data))

    def update(self, obj, data):
        if "remind_on" in data and data["remind_on"] != obj.remind_on:
            obj.reminded_at = None  # a new date is a new reminder
        return super().update(obj, self._done(data))


@untyped_schema
@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([RecordThrottle])
def records(request):
    mine = Record.objects.filter(user=request.user).select_related("species")
    if request.method == "POST":
        if mine.count() >= MAX_RECORDS:
            return Response(
                {"detail": f"You can keep up to {MAX_RECORDS} records. Delete some first."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        s = RecordSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(user=request.user)
        return Response(s.data, status=status.HTTP_201_CREATED)

    today = timezone.localdate()
    waiting = mine.filter(remind_on__isnull=False, done_at__isnull=True)
    qs = mine
    if request.query_params.get("view") == "reminders":
        qs = waiting.order_by("remind_on", "pk")
    q = request.query_params.get("q", "").strip()[:100]
    if q:
        qs = qs.filter(Q(title__icontains=q) | Q(animal__icontains=q) | Q(notes__icontains=q))
    page = request.query_params.get("page", "1")
    page = max(int(page), 1) if page.isdigit() and len(page) < 5 else 1
    rows = list(qs[(page - 1) * PAGE_SIZE : page * PAGE_SIZE + 1])
    return Response(
        {
            "results": RecordSerializer(rows[:PAGE_SIZE], many=True).data,
            "has_more": len(rows) > PAGE_SIZE,
            "due": waiting.filter(remind_on__lte=today).count(),
        }
    )


@untyped_schema
@api_view(["PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
@throttle_classes([RecordThrottle])
def record(request, pk):
    obj = get_object_or_404(Record, pk=pk, user=request.user)
    if request.method == "DELETE":
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    s = RecordSerializer(obj, data=request.data, partial=True)
    s.is_valid(raise_exception=True)
    s.save()
    return Response(s.data)


def send_reminders() -> dict:
    """Daily task: one notification per user whose reminders fell due. The text says how many and
    never what: a notification can be read on a locked screen. Without push nothing is marked."""
    from apps.push import service as push

    if not push.enabled():
        return {"skipped": "notifications are not set up"}
    due = Record.objects.filter(
        remind_on__lte=timezone.localdate(), reminded_at__isnull=True, done_at__isnull=True
    )
    by_user: dict[int, list[int]] = {}
    for user_id, pk in due.order_by(F("remind_on")).values_list("user_id", "pk"):
        by_user.setdefault(user_id, []).append(pk)
    devices = 0
    from django.contrib.auth import get_user_model

    for user in get_user_model().objects.filter(pk__in=by_user, is_active=True):
        pks = by_user[user.pk]
        n = len(pks)
        sent = push.notify(
            user,
            "VetSphere reminder",
            f"{n} reminder{'s are' if n != 1 else ' is'} due today.",
            "/records",
        )
        if sent:
            Record.objects.filter(pk__in=pks).update(reminded_at=timezone.now())
        devices += sent
    return {"users_with_due_reminders": len(by_user), "notified_devices": devices}
