"""Draft doses from FDA-approved animal labels into the review queue (ingestion/label_doses.py).

    python manage.py draft_label_doses

Run by hand after the US catalogue is loaded. Drafts stay hidden until a veterinarian approves them.
"""

from django.core.management.base import BaseCommand

from apps.ingestion.label_doses import as_json, draft_doses


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, help="store at most this many drafts")

    def handle(self, *args, **opts):
        self.stdout.write(as_json(draft_doses(opts["limit"])))
