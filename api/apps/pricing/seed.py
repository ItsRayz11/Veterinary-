"""Shops whose published price list can be read (robots.txt checked December 2026).

Added switched off: a person reads the shop's terms first, then turns it on in the admin or with
`manage.py read_shop_prices --enable "<name>"`. The list is data/shops.json; empty `categories`
means every product type is read.
"""

import json
from pathlib import Path

from apps.countries.models import Country

from .models import PriceShop

SHOPS = json.loads((Path(__file__).parent / "data" / "shops.json").read_text(encoding="utf-8"))


def load_price_shops() -> int:
    """Add missing shops, switched off. A shop staff have changed is never touched."""
    countries = {c.iso2: c for c in Country.objects.all()}
    added = 0
    for shop in SHOPS:
        if shop["country"] in countries:
            fields = {**shop, "country": countries[shop["country"]]}
            _, created = PriceShop.objects.get_or_create(
                base_url=fields.pop("base_url"), defaults=fields
            )
            added += created
    return added
