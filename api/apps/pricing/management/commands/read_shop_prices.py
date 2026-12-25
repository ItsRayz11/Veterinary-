"""Read shops' published price lists now (apps/pricing/shops.py), whatever the weekly schedule says.

    python manage.py read_shop_prices --enable "Shop name"   # after reading its terms

Without --enable only shops that are already switched on are read.
"""

import json

from django.core.management.base import BaseCommand, CommandError

from apps.pricing.models import PriceShop
from apps.pricing.rates import refresh
from apps.pricing.shops import run


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument("--enable", action="append", default=[], metavar="NAME")

    def handle(self, *args, **opts):
        for name in opts["enable"]:
            if not PriceShop.objects.filter(name=name).update(enabled=True):
                raise CommandError(f"No shop is called {name!r}")
        refresh()
        self.stdout.write(json.dumps(run(force=True), indent=2))
