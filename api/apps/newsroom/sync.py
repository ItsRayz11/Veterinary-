"""Keep a newsroom item in step when a person approves, edits or rejects what it produced."""

from apps.content.models import Article, ArticleStatus
from apps.opportunities.models import ListingStatus

from .models import ItemStatus, NewsItem
from .watch import finish

LIVE, HELD, GONE = ItemStatus.PUBLISHED, ItemStatus.HELD, ItemStatus.REMOVED
ARTICLE = {
    ArticleStatus.PUBLISHED: (LIVE, "Approved by an editor"),
    ArticleStatus.SCHEDULED: (LIVE, "Approved by an editor, with a publish date"),
    ArticleStatus.REVIEW: (HELD, "Sent back for approval"),
    ArticleStatus.DRAFT: (GONE, "Unpublished by staff"),
    ArticleStatus.REJECTED: (GONE, "Rejected by staff"),
}
LISTING = {
    ListingStatus.APPROVED: (LIVE, "Approved by a moderator"),
    ListingStatus.PENDING: (HELD, "Sent back to the moderators"),
    ListingStatus.REJECTED: (GONE, "Rejected by a moderator"),
}


def on_output_saved(sender, instance, created, raw=False, **kwargs):
    if created or raw:
        return
    is_article = sender is Article
    link = {"article" if is_article else sender._meta.model_name: instance}
    status, why = (ARTICLE if is_article else LISTING)[instance.status]
    for item in NewsItem.objects.filter(status__in=(LIVE, HELD, GONE), **link).exclude(
        status=status
    ):
        finish(item, status, "publish", why)
