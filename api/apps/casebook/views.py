"""A user's own records. Every query starts from `request.user`, so an id from another account is
simply not found."""

from django.contrib.contenttypes.models import ContentType
from django.db import transaction
from django.db.models import F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from apps.accounts.permissions import IsEditor
from apps.clinical.models import CareSchedule
from apps.core import dates
from apps.core.crud import crud_views, simple_row
from apps.core.models import PUBLIC_STATUSES, ReviewStatus
from apps.core.review import set_review_status
from apps.core.schema import untyped_schema
from apps.core.throttling import UserThrottle
from apps.countries.models import Country
from apps.sources import linking
from apps.sources.models import SourceLink
from apps.species.models import Species

from .models import Record

MAX_RECORDS = 2000
MAX_DETAILS = 20
PAGE_SIZE = 30
MAX_REPEAT = 1000
MAX_START_DAYS = 40 * 366


CARRIED = (
    "user", "kind", "title", "animal", "species", "age", "weight", "details", "notes",
    "repeat_every", "repeat_unit",
)  # fmt: skip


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
            "repeat_every",
            "repeat_unit",
            "repeat_left",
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

    def validate(self, attrs):
        def value(name):
            return attrs[name] if name in attrs else getattr(self.instance, name, None)

        every, unit = value("repeat_every"), value("repeat_unit")
        if bool(every) != bool(unit):
            raise serializers.ValidationError({"repeat_every": "Give a number and a unit."})
        if every and every > MAX_REPEAT:
            raise serializers.ValidationError({"repeat_every": "That is too long."})
        if every and not value("remind_on"):
            raise serializers.ValidationError({"remind_on": "Choose the first date."})
        return attrs

    def _done(self, data):
        if "done" in data:
            data["done_at"] = timezone.now() if data.pop("done") else None
        return data

    def create(self, data):
        return super().create(self._done(data))

    @staticmethod
    def _continue_series(obj):
        """Write the next reminder of a repeating record, or take it back when "done" is undone."""
        following = Record.objects.filter(follows=obj).first()
        if obj.done_at is None:
            if following and following.done_at is None:
                following.delete()
        elif obj.repeat_every and obj.repeat_left != 0 and following is None:
            Record.objects.create(
                follows=obj,
                remind_on=dates.add(timezone.localdate(), obj.repeat_every, obj.repeat_unit),
                repeat_left=None if obj.repeat_left is None else obj.repeat_left - 1,
                **{f: getattr(obj, f) for f in CARRIED},
            )

    def update(self, obj, data):
        if "remind_on" in data and data["remind_on"] != obj.remind_on:
            obj.reminded_at = None  # a new date is a new reminder
        toggled = "done" in data
        with transaction.atomic():
            Record.objects.select_for_update().get(pk=obj.pk)  # two taps make one next reminder
            obj = super().update(obj, self._done(data))
            if toggled:
                self._continue_series(obj)
        return obj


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


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def care_schedules(request):
    """Vaccination and deworming schedules a veterinarian has signed off."""
    rows = list(CareSchedule.objects.signed_off().select_related("species", "country")[:200])
    sources: dict[int, list[dict]] = {}
    for link in SourceLink.objects.filter(
        content_type=ContentType.objects.get_for_model(CareSchedule),
        object_id__in=[s.pk for s in rows],
    ).select_related("source"):
        x = link.source
        sources.setdefault(link.object_id, []).append({"id": x.pk, "title": x.title, "url": x.url})
    return Response(
        {
            "results": [
                {
                    "id": s.pk,
                    "title": s.title,
                    "kind": s.kind,
                    "species": s.species.slug,
                    "species_name": s.species.name,
                    "country": s.country.name if s.country_id else None,
                    "anchor": s.anchor,
                    "anchor_label": s.get_anchor_display(),
                    "notes": s.notes,
                    "steps": [
                        {"when": p.when, "label": p.label, "note": p.note} for p in s.parsed()
                    ],
                    "sources": sources.get(s.pk, []),
                }
                for s in rows
            ]
        }
    )


def _after_schedule_save(obj, request, created):
    """New schedules wait for review, and an edited one waits again: a sign-off covers only the
    text the veterinarian read. The web address becomes a linked source."""
    if created:
        obj.submitted_by = request.user
        obj.save(update_fields=["submitted_by", "updated_at"])
    linking.link_record(obj)
    if obj.review_status in PUBLIC_STATUSES:
        set_review_status(obj, ReviewStatus.NEEDS_VERIFICATION, request.user, "Schedule edited")


SCHEDULE_FIELDS = [
    "title", "kind", "species", "country", "anchor", "steps", "notes", "source_url",
]  # fmt: skip
staff_schedules, staff_schedule = crud_views(
    CareSchedule, fields=SCHEDULE_FIELDS, perm=IsEditor, name="care_schedule",
    after_save=_after_schedule_save,
    row=simple_row(
        SCHEDULE_FIELDS,
        lambda s: {
            "species_name": s.species.name, "review_status": s.review_status,
            "status_label": s.get_review_status_display(),
        },
    ),
    queryset=lambda: CareSchedule.objects.select_related("species"),
)  # fmt: skip


@untyped_schema
@api_view(["GET"])
@permission_classes([IsEditor])
def schedule_choices(request):
    """Animals and countries with their ids, for the staff form."""
    rows = [{"kind": "species", "id": s.pk, "name": s.name} for s in Species.objects.all()]
    rows += [
        {"kind": "country", "id": c.pk, "name": c.name}
        for c in Country.objects.filter(is_active=True)
    ]
    return Response({"results": rows})


class StartSerializer(serializers.Serializer):
    schedule = serializers.PrimaryKeyRelatedField(queryset=CareSchedule.objects.none())
    start_on = serializers.DateField()
    animal = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["schedule"].queryset = CareSchedule.objects.signed_off()

    def validate_start_on(self, value):
        if abs((value - timezone.localdate()).days) > MAX_START_DAYS:
            raise serializers.ValidationError("Check the year.")
        return value


@untyped_schema
@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([RecordThrottle])
def start_schedule(request):
    """Turn a signed-off schedule into this user's reminders. Dates already past are left out; a
    repeating step continues from its next date."""
    s = StartSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    plan, today = s.validated_data["schedule"], timezone.localdate()
    if Record.objects.filter(user=request.user).count() + len(plan.parsed()) > MAX_RECORDS:
        return Response({"detail": f"You can keep up to {MAX_RECORDS} records."}, status=400)
    rows = []
    for step in plan.parsed():
        on = dates.add(s.validated_data["start_on"], step.after, step.after_unit)
        n = 0
        while on < today and step.every:
            n += 1
            on = dates.add(
                dates.add(s.validated_data["start_on"], step.after, step.after_unit),
                n * step.every,
                step.every_unit,
            )
        if on < today:
            continue
        rows.append(
            Record(
                user=request.user,
                kind=plan.kind,
                title=step.label[:160],
                animal=s.validated_data["animal"],
                species=plan.species,
                details=[["Schedule", plan.title]],
                notes=step.note,
                remind_on=on,
                repeat_every=step.every,
                repeat_unit=step.every_unit or "",
            )  # fmt: skip
        )
    Record.objects.bulk_create(rows)
    return Response({"created": len(rows)}, status=status.HTTP_201_CREATED)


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
