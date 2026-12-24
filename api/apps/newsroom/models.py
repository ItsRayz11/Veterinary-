"""The automatic newsroom: official pages in, checked articles and listings out.

A `NewsItem` is one page found on one registered website. It moves through fixed stages and every
step it takes is written to `NewsEvent`, every AI call to `NewsCall`, so the admin panel can show
exactly what happened, what it cost and why something was not published.
"""

import re
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from apps.core.models import TimeStampedModel


class ClaudeModel(models.TextChoices):
    OPUS = "claude-opus-5-6", "Claude Opus 5.6"
    SONNET = "claude-sonnet-5-6", "Claude Sonnet 5.6"
    HAIKU = "claude-haiku-5-5", "Claude Haiku 5.5"


class NewsroomSettings(TimeStampedModel):
    """One row (pk 1). Off, and with a zero budget, until an admin switches it on."""

    enabled = models.BooleanField(default=False)
    monthly_budget_usd = models.DecimalField(
        max_digits=8, decimal_places=2, default=Decimal("0"), help_text="0 = no AI calls"
    )
    max_articles_per_day = models.PositiveSmallIntegerField(default=3)
    max_items_per_run = models.PositiveSmallIntegerField(
        default=40, help_text="Pages the AI may look at in one run"
    )
    sort_model = models.CharField(
        max_length=40, choices=ClaudeModel.choices, default=ClaudeModel.OPUS
    )
    write_model = models.CharField(
        max_length=40, choices=ClaudeModel.choices, default=ClaudeModel.OPUS
    )
    check_model = models.CharField(
        max_length=40, choices=ClaudeModel.choices, default=ClaudeModel.OPUS
    )
    last_run_at = models.DateTimeField(null=True, blank=True, editable=False)
    # Known only to the machine that runs the job (GitHub Actions), so it reports back here.
    runner_has_key = models.BooleanField(null=True, editable=False)
    last_note = models.CharField(max_length=300, blank=True, editable=False)

    class Meta:
        verbose_name_plural = "newsroom settings"

    def __str__(self):
        return "Newsroom settings"

    def clean(self):
        if self.monthly_budget_usd < 0:
            raise ValidationError("The budget cannot be negative.")

    @classmethod
    def load(cls) -> "NewsroomSettings":
        return cls.objects.get_or_create(pk=1)[0]


class SourceType(models.TextChoices):
    FEED = "feed", "RSS / Atom feed"
    PAGE = "page", "Web page that lists links"


class NewsSource(TimeStampedModel):
    """A public web page or feed that is read once a day. Facts and links only are taken from it;
    its text is never republished."""

    name = models.CharField(max_length=160)
    organization = models.CharField(max_length=200, help_text="Shown as the publisher")
    country = models.ForeignKey(
        "countries.Country", null=True, blank=True, on_delete=models.SET_NULL, related_name="+",
        help_text="Empty = international",
    )  # fmt: skip
    url = models.URLField(max_length=500, unique=True)
    # The address in newsroom/data this came from, so editing `url` does not bring the old one back.
    seed_url = models.URLField(max_length=500, blank=True, editable=False)
    type = models.CharField(max_length=4, choices=SourceType.choices, default=SourceType.PAGE)
    link_pattern = models.CharField(
        max_length=200, blank=True, help_text="Regex: only links whose address matches are read"
    )
    vet_only = models.BooleanField(
        default=False,
        help_text="Everything here is veterinary. Otherwise pages without animal-health or "
        "livestock words are skipped before any AI is used.",
    )
    enabled = models.BooleanField(default=True)
    last_run_at = models.DateTimeField(null=True, blank=True, editable=False)
    last_ok_at = models.DateTimeField(null=True, blank=True, editable=False)
    last_error = models.CharField(max_length=300, blank=True, editable=False)
    consecutive_failures = models.PositiveSmallIntegerField(default=0, editable=False)
    last_found = models.PositiveSmallIntegerField(default=0, editable=False)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    def clean(self):
        if not self.url.startswith(("https://", "http://")):
            raise ValidationError("Use an http(s) address.")
        try:
            re.compile(self.link_pattern)
        except re.error as exc:
            raise ValidationError({"link_pattern": f"Not a valid pattern: {exc}"}) from exc


class ItemStatus(models.TextChoices):
    NEW = "new", "Found"
    READ = "read", "Read"
    SORTED = "sorted", "Sorted, waiting to be written"
    PUBLISHED = "published", "Published"
    HELD = "held", "Waiting for approval"
    SKIPPED = "skipped", "Not used"
    REJECTED = "rejected", "Failed the checks"
    FAILED = "failed", "Error"
    REMOVED = "removed", "Taken down"


OPEN_STATUSES = (ItemStatus.NEW, ItemStatus.READ, ItemStatus.SORTED)


class ItemKind(models.TextChoices):
    JOB = "job", "Job"
    SCHOLARSHIP = "scholarship", "Scholarship"
    ADMISSION = "admission", "Admission"
    EVENT = "event", "Event"
    NEWS = "news", "News"
    PAST_PAPER = "past_paper", "Past paper"
    BOOK = "book", "Book"


class NewsItem(TimeStampedModel):
    source = models.ForeignKey(NewsSource, on_delete=models.CASCADE, related_name="items")
    url = models.URLField(max_length=1000, unique=True)
    title = models.CharField(max_length=300, blank=True)
    # Internal evidence for the fact check; never shown publicly.
    text = models.TextField(blank=True)
    status = models.CharField(
        max_length=10, choices=ItemStatus.choices, default=ItemStatus.NEW, db_index=True
    )
    kind = models.CharField(max_length=12, choices=ItemKind.choices, blank=True)
    clinical = models.BooleanField(default=False)
    details = models.JSONField(default=dict, blank=True)
    reason = models.CharField(max_length=400, blank=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    queued_at = models.DateTimeField(default=timezone.now)  # found, or sent back for another try
    finished_at = models.DateTimeField(null=True, blank=True, db_index=True)
    merged_into = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="merged"
    )
    article = models.ForeignKey(
        "content.Article", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    job = models.ForeignKey(
        "opportunities.Job", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    scholarship = models.ForeignKey(
        "opportunities.Scholarship", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="+",
    )  # fmt: skip
    past_paper = models.ForeignKey(
        "education.PastPaper", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    book = models.ForeignKey(
        "education.BookReference", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="+",
    )  # fmt: skip
    link_checked_at = models.DateTimeField(null=True, blank=True)
    link_failures = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["-created_at", "-pk"]

    def __str__(self):
        return self.title or self.url

    @property
    def output(self):
        """The public record this page became, if any."""
        return self.article or self.job or self.scholarship or self.past_paper or self.book


class NewsEvent(models.Model):
    """One line of an item's history: which stage, what it decided and why."""

    item = models.ForeignKey(NewsItem, on_delete=models.CASCADE, related_name="events")
    at = models.DateTimeField(auto_now_add=True)
    stage = models.CharField(max_length=12)
    ok = models.BooleanField(default=True)
    message = models.CharField(max_length=600)

    class Meta:
        ordering = ["pk"]

    def __str__(self):
        return f"{self.stage}: {self.message}"


class NewsCall(models.Model):
    """One AI call: sizes, cost and outcome. Prompts and answers are not stored."""

    at = models.DateTimeField(auto_now_add=True, db_index=True)
    item = models.ForeignKey(NewsItem, null=True, on_delete=models.SET_NULL, related_name="calls")
    stage = models.CharField(max_length=12)
    model = models.CharField(max_length=40)
    input_tokens = models.PositiveIntegerField(default=0)
    output_tokens = models.PositiveIntegerField(default=0)
    cost_usd = models.DecimalField(max_digits=9, decimal_places=5, default=Decimal("0"))
    ms = models.PositiveIntegerField(default=0)
    ok = models.BooleanField(default=True)
    error = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["-at"]

    def __str__(self):
        return f"{self.stage} {self.model} {self.cost_usd}"
