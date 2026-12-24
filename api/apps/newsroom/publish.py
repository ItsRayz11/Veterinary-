"""Turn a checked page into a public record. The only place the newsroom makes anything public."""

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.automation import safe_http
from apps.automation.policy import looks_suspicious
from apps.automation.tasks import bot_user
from apps.content.models import Article, ArticleRevision, ArticleStatus, strip_markup
from apps.core.models import AuditLog
from apps.education.models import BookReference, PastPaper
from apps.opportunities.models import Job, JobType, Listing, ListingStatus, Scholarship

from . import checks, pictures
from .models import ItemKind, ItemStatus, NewsItem
from .watch import finish

CREDIT = "VetSphere newsroom"
CATEGORY = {ItemKind.NEWS: "News", ItemKind.EVENT: "Events", ItemKind.ADMISSION: "Admissions"}
LINK_NOTE = "Link to the publisher's own page; nothing is copied or hosted here"


def _audit(action: str, obj, item: NewsItem) -> None:
    AuditLog.objects.create(
        actor=None, action=action, object_type=obj._meta.label, object_id=str(obj.pk),
        after={"newsroom_item": item.pk, "source": item.url[:300]},
    )  # fmt: skip


def _published(item: NewsItem, obj, what: str) -> NewsItem:
    _audit("newsroom_published", obj, item)
    return finish(item, ItemStatus.PUBLISHED, "publish", f"Published as {what}")


def secure_url(url: str) -> str:
    """The https form of an address, or "" when the site does not answer there."""
    if url.startswith("https://"):
        return url
    url = url.replace("http://", "https://", 1)
    try:
        return url if safe_http.fetch(url, max_bytes=3_000_000, timeout=10)[0] == 200 else ""
    except safe_http.FetchError:
        return ""


def listing(item: NewsItem) -> NewsItem:
    d, page = item.details, f"{item.title}\n{item.text}"
    model = Job if item.kind == ItemKind.JOB else Scholarship
    title = strip_markup(d["title"] or item.title).strip()[:200]
    org = d["organization"] if checks.on_page(d["organization"], page) else item.source.organization
    today = timezone.localdate()
    closes = checks.deadline(d["closes_on"], d["closes_on_quote"], page)
    if looks_suspicious(page):
        return finish(
            item, ItemStatus.REJECTED, "check", "Asks for a payment: possible scam", False
        )
    if closes and closes < today:
        return finish(item, ItemStatus.SKIPPED, "check", f"Closed on {closes}")
    if model.objects.filter(apply_url=item.url).exists() or any(
        checks.similar(title, t)
        for t in model.objects.public()
        .filter(organization__iexact=org[:200])
        .values_list("title", flat=True)
    ):
        return finish(item, ItemStatus.SKIPPED, "check", "Already listed on VetSphere")
    summary = strip_markup(d["summary"]).strip()
    if checks.is_clinical(summary):
        summary = ""  # no person reads listings first, so they carry no clinical statements
    if checks.strange_numbers(f"{title} {summary}", page):
        summary, title = "", (item.title or title)[:200]  # fall back to the page's own heading
    closing = "" if closes else " The page we read gives no closing date we could confirm."
    text = (
        f"{summary}\n\nListed automatically from the official notice by {item.source.organization}."
        f"{closing} Read the full notice for eligibility and how to apply."
    ).strip()
    extra = (
        {
            "city": d["city"][:100] if checks.on_page(d["city"], page) else "",
            "job_type": d["job_type"] or JobType.UNSPECIFIED,
        }
        if model is Job
        else {"level": d["level"], "funding": d["funding"]}
    )
    with transaction.atomic():
        obj = model.objects.create(
            title=title, organization=org[:200], country=item.source.country,
            description=text[:3000], apply_url=item.url, closes_on=closes,
            expires_on=Listing.default_expiry(closes, today),
            status=ListingStatus.APPROVED, moderated_at=timezone.now(), submitted_by=bot_user(),
            automatic=True,
            moderation_note="Published automatically by the newsroom", **extra,
        )  # fmt: skip
        if model is Job:
            item.job = obj
        else:
            item.scholarship = obj
        return _published(item, obj, f"a {item.get_kind_display().lower()} listing")


def study_link(item: NewsItem) -> NewsItem:
    d, page = item.details, f"{item.title}\n{item.text}\n{item.source.organization}"
    if len(item.url) > 200:  # URLField length on both models
        return finish(item, ItemStatus.SKIPPED, "check", "The address is too long to store")
    if item.kind == ItemKind.PAST_PAPER:
        need = {k: str(d[k] or "") for k in ("university", "degree", "course", "year")}
        if missing := [k for k, v in need.items() if not checks.on_page(v, page)]:
            why = f"Not stated on the page: {', '.join(missing)}"
            return finish(item, ItemStatus.SKIPPED, "check", why)
        same = Q(legal_source_url=item.url) | Q(
            university__iexact=need["university"], degree__iexact=need["degree"],
            course__iexact=need["course"], year=d["year"],
        )  # fmt: skip
        if PastPaper.objects.filter(same).exists():
            return finish(item, ItemStatus.SKIPPED, "check", "This past paper is already listed")
        with transaction.atomic():
            item.past_paper = PastPaper.objects.create(
                university=need["university"][:160], degree=need["degree"][:80],
                course=need["course"][:160], year=d["year"], country=item.source.country,
                legal_source_url=item.url, license_note=LINK_NOTE, is_published=True,
            )  # fmt: skip
            return _published(item, item.past_paper, "a past-paper link")
    title = d["title"] if checks.on_page(d["title"], page) else item.title
    if any(checks.similar(title, t) for t in BookReference.objects.values_list("title", flat=True)):
        return finish(item, ItemStatus.SKIPPED, "check", "This book is already listed")
    with transaction.atomic():
        item.book = BookReference.objects.create(
            title=title[:300], url=item.url, is_published=True,
            authors=d["authors"][:300] if checks.on_page(d["authors"], page) else "",
            note=f"Listed from {item.source.organization}"[:300],
        )  # fmt: skip
        return _published(item, item.book, "a book link")


def article(item: NewsItem, draft, evidence: list[NewsItem], clinical: bool) -> NewsItem:
    """Low-risk articles go live. Clinical ones are saved for a vet and stay invisible."""
    used = set(Article.objects.exclude(image_url="").values_list("image_url", flat=True))
    no_photo = " (no licensed photo found)"
    try:
        picture = pictures.find(item.details.get("image_search", ""), used) or {}
    except safe_http.FetchError as exc:  # an article without a photo is still worth publishing
        picture, no_photo = {}, f" (photo search failed: {exc})"
    with transaction.atomic():
        bot = bot_user()
        a = Article(
            title=draft.title.strip()[:200], excerpt=draft.excerpt.strip()[:300],
            body=draft.body.strip(), category=CATEGORY.get(item.kind, "News"),
            tags=", ".join(t.strip().replace(",", " ")[:30] for t in draft.tags[:5]),
            author=bot, author_credit=CREDIT, ai_assisted=True, medical=clinical,
            auto_published=not clinical,
            references="\n".join(e.url.replace("http://", "https://", 1) for e in evidence),
            meta_description=draft.excerpt.strip()[:170],
            status=ArticleStatus.REVIEW if clinical else ArticleStatus.PUBLISHED,
            publish_at=None if clinical else timezone.now(), **picture,
        )  # fmt: skip
        a.full_clean(exclude=["slug"])
        a.save()
        ArticleRevision.objects.create(
            article=a, number=1, title=a.title, body=a.body, edited_by=bot
        )
        item.article, item.clinical = a, clinical
        for e in evidence:
            if e.pk != item.pk:
                e.merged_into = item
                finish(e, ItemStatus.SKIPPED, "write", f"Used as a second source for: {a.title}")
        if clinical:
            _audit("newsroom_held", a, item)
            why = "Clinical topic: written, but not public until a vet approves it"
            return finish(item, ItemStatus.HELD, "publish", why)
        return _published(item, a, "an article" + ("" if picture else no_photo))


def take_down(item: NewsItem, reason: str, actor=None) -> NewsItem:
    """Hide the public record this item produced. Nothing is deleted."""
    obj = item.output
    with transaction.atomic():
        finish(item, ItemStatus.REMOVED, "publish", reason)  # first, so sync.py has nothing to add
        if isinstance(obj, Article):
            obj.status, obj.auto_published, obj.reviewed_by = ArticleStatus.DRAFT, False, None
        elif isinstance(obj, Listing):
            obj.status, obj.moderation_note = ListingStatus.REJECTED, reason[:300]
        elif obj is not None:
            obj.is_published = False
        if obj is not None:
            obj.save()
            AuditLog.objects.create(
                actor=actor, action="newsroom_taken_down", object_type=obj._meta.label,
                object_id=str(obj.pk), reason=reason,
            )  # fmt: skip
    return item
