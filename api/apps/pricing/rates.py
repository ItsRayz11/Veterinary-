"""Daily exchange rates for the "about this much" conversions beside a price.

ExchangeRate-API's open endpoint needs no key, updates once a day and may be cached; it asks for a
credit link, which the price table shows (https://www.exchangerate-api.com/docs/free).
"""

import json
from datetime import UTC, datetime
from decimal import Decimal

from django.conf import settings

from apps.automation import safe_http
from apps.countries.models import Country
from apps.marketplace.models import FxRate

URL = "https://open.er-api.com/v6/latest/USD"
CREDIT = {"name": "Exchange Rate API", "url": "https://www.exchangerate-api.com"}


def refresh() -> dict:
    status, body, _ = safe_http.fetch(URL, timeout=15)
    data = json.loads(body) if status == 200 else {}
    if data.get("result") != "success" or data.get("base_code") != "USD":
        raise ValueError(f"No exchange rates (HTTP {status})")
    as_of = datetime.fromtimestamp(data["time_last_update_unix"], UTC)
    wanted = {"USD", *settings.PRICE_DISPLAY_CURRENCIES}
    wanted |= set(Country.objects.filter(is_active=True).values_list("currency_code", flat=True))
    updated = []
    for code in sorted(wanted):
        per_usd = Decimal(str(data["rates"].get(code, 0)))
        if per_usd <= 0:
            continue
        FxRate.objects.update_or_create(
            currency=code,
            defaults={
                "usd_per_unit": (1 / per_usd).quantize(Decimal("0.00000001")),
                "as_of": as_of,
                "source_note": f"{CREDIT['name']}, {CREDIT['url']}",
            },
        )
        updated.append(code)
    return {"updated": updated, "as_of": as_of.isoformat()}
