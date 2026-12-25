"""The automatic path from import to public listing, with a short list of what is left for a person.

What it does on its own, daily (task `autopilot`):
  * a registered source whose terms the owner has accepted: field mapping and first batch are
    approved when nearly every record passes the factual checks, later imports are published;
  * registration applications of a country the owner has opened: new valid ones are listed.

What it never does: accept a publisher's terms, release a held import, or publish anything
clinical. Doses, withdrawal periods, interactions and safety notes wait for a veterinarian
(docs/CLINICAL_GOVERNANCE.md); `publishing` can only touch the factual catalogue models.
"""

from apps.clinical.models import ClinicalRecord
from apps.core.models import PUBLIC_STATUSES
from apps.core.review import QUEUE_STATUSES, publishable_models
from apps.countries.models import Country
from apps.pharma.models import ListingKind, Product

from . import publishing
from .models import DataSource
from .tasks import bot_user

MIN_VALID_SHARE = 0.9  # of a first batch; below it a person looks at the file


def run() -> dict:
    by = bot_user()
    published: dict[str, int] = {}
    waiting: list[str] = []

    def add(counts: dict) -> None:
        for k, n in counts.items():
            published[k] = published.get(k, 0) + n

    sources = DataSource.objects.filter(
        import_enabled=True, paused=False, terms_confirmed_at__isnull=False
    ).exclude(importer="")
    for source in sources:
        if source.held_reason:
            waiting.append(f"{source.name}: {source.held_reason}")
            continue
        first = not source.first_batch_approved_at
        if not first and not source.auto_publish:
            continue  # an admin switched automatic publishing off
        validation = publishing.validate_registrations(source)
        good, bad = len(validation.ok), sum(validation.problems.values())
        if not good:
            continue
        if first:
            if good < MIN_VALID_SHARE * (good + bad):
                waiting.append(f"{source.name}: {bad} of {good + bad} records failed the checks")
                continue
            if not (source.regulator_name and source.attribution_text):
                waiting.append(f"{source.name}: regulator name or attribution text is missing")
                continue
            if not source.mapping_approved_at:
                publishing.approve_mapping(source, by)
            add(publishing.approve_first_batch(source, by)["published"])
            source.auto_publish = True
            source.save(update_fields=["auto_publish", "updated_at"])
        else:
            add(publishing.publish_after_sync(source, by)["published"])

    opened = Product.objects.filter(
        listing_kind=ListingKind.APPLICATION, review_status__in=[s.value for s in PUBLIC_STATUSES]
    ).values("manufacturer__country")
    for country in Country.objects.filter(pk__in=opened):
        add(publishing.publish_applications(country, by, reason="Automatic listing"))

    return {
        "published": {k: n for k, n in published.items() if n},
        "waiting_for_admin": waiting,
        "waiting_for_vet": clinical_queue(),
    }


def clinical_queue() -> int:
    """Clinical records only a veterinarian can release."""
    return sum(
        m.objects.filter(review_status__in=[s.value for s in QUEUE_STATUSES]).count()
        for m in publishable_models().values()
        if issubclass(m, ClinicalRecord)
    )
