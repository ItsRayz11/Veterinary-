from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.core.dates import DateUnit
from apps.core.models import TimeStampedModel


class RecordKind(models.TextChoices):
    DOSE = "dose", "Dose"
    CALCULATION = "calculation", "Calculation"
    WITHDRAWAL = "withdrawal", "Withdrawal"
    VACCINATION = "vaccination", "Vaccination"
    DEWORMING = "deworming", "Deworming"
    FOLLOW_UP = "follow_up", "Follow-up"
    NOTE = "note", "Note"


class Record(TimeStampedModel):
    """A signed-in user's own note about an animal or a calculation. Private to that user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="records"
    )
    kind = models.CharField(max_length=12, choices=RecordKind.choices, default=RecordKind.NOTE)
    title = models.CharField(max_length=160)
    animal = models.CharField(max_length=80, blank=True, help_text="Name or tag number")
    species = models.ForeignKey(
        "species.Species", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    age = models.CharField(max_length=40, blank=True)
    weight = models.CharField(max_length=40, blank=True)
    details = models.JSONField(default=list, blank=True)  # [[label, value], ...] as displayed
    notes = models.TextField(blank=True, max_length=4000)
    remind_on = models.DateField(null=True, blank=True)
    reminded_at = models.DateTimeField(null=True, blank=True, editable=False)
    done_at = models.DateTimeField(null=True, blank=True)
    # A repeating reminder: marking it done writes the next one, counted from that day.
    repeat_every = models.PositiveSmallIntegerField(null=True, blank=True)
    repeat_unit = models.CharField(max_length=5, choices=DateUnit.choices, blank=True)
    repeat_left = models.PositiveSmallIntegerField(
        null=True, blank=True, help_text="Repeats still to come; empty = no end"
    )
    follows = models.OneToOneField(
        "self",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="next",
        editable=False,
    )

    class Meta:
        ordering = ["-created_at", "-pk"]
        indexes = [
            models.Index(fields=["user", "-created_at"]),
            models.Index(
                fields=["remind_on"],
                name="casebook_due",
                condition=Q(reminded_at__isnull=True, done_at__isnull=True),
            ),
        ]

    def __str__(self):
        return f"record {self.pk}"  # never the content: this string reaches logs
