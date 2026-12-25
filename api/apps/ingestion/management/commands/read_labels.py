"""Read official labels for pack pictures and withdrawal wording (ingestion/label_facts.py).

    python manage.py read_labels us
    python manage.py read_labels uk --limit 50

Withdrawal wording waits for a veterinarian in the review queue; links and pictures show at once.
"""

import json

from django.core.management.base import BaseCommand

from apps.ingestion import label_facts


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument("publisher", choices=["us", "uk"])
        parser.add_argument("--limit", type=int, help="read at most this many labels")

    def handle(self, *args, **opts):
        run = {"us": label_facts.run_us, "uk": label_facts.run_uk}[opts["publisher"]]
        self.stdout.write(json.dumps(run(opts["limit"]), indent=2))
