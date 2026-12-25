"""Draft doses from FDA-approved animal labels into the review queue (ingestion/label_doses.py).

    python manage.py draft_label_doses
    python manage.py draft_label_doses --refresh   # correct drafts still waiting, add none

Run by hand after the US catalogue is loaded. Drafts stay hidden until a veterinarian approves them.
"""

from django.core.management.base import BaseCommand

from apps.ingestion.label_doses import as_json, draft_doses, refresh_drafts


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, help="store at most this many drafts")
        parser.add_argument("--refresh", action="store_true")

    def handle(self, *args, **opts):
        self.stdout.write(
            as_json(refresh_drafts() if opts["refresh"] else draft_doses(opts["limit"]))
        )
