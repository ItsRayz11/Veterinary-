"""Shop prices: matched strictly, converted with a dated rate, hidden when old or switched off."""

import json
from datetime import timedelta
from decimal import Decimal

import pytest
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.countries.models import Country
from apps.marketplace.models import FxRate
from apps.pharma.models import Product
from apps.pricing import rates, seed, shops
from apps.pricing.models import PriceShop, ShopPrice

pytestmark = pytest.mark.django_db
SLUG = "dev-enro-1"


@pytest.fixture
def shop():
    call_command("seed_dev_catalog")
    return PriceShop.objects.create(
        name="Fixture shop",
        country=Country.objects.get(iso2="PK"),
        currency="PKR",
        base_url="https://shop.example",
        enabled=True,
    )


def listing(title, vendor, price="280.00", **kw):
    return {
        "title": title,
        "vendor": vendor,
        "handle": title.lower().replace(" ", "-"),
        "variants": [{"price": price, "available": True}, {"price": "1.00", "available": False}],
        **kw,
    }


def serve(monkeypatch, rows, status=200):
    body = json.dumps({"products": rows}).encode()
    monkeypatch.setattr(shops.safe_http, "allowed_by_robots", lambda url: True)
    monkeypatch.setattr(shops.safe_http, "fetch", lambda url, **kw: (status, body, {}))


def prices():
    return APIClient().get(f"/api/v1/products/{SLUG}/prices/").json()


def test_only_a_clear_match_gets_a_price(shop, monkeypatch):
    p = Product.objects.select_related("manufacturer").get(slug=SLUG)
    maker = p.manufacturer.name
    Product.objects.filter(pk=p.pk).update(description="Dosage form: Injection, Solution.")
    serve(
        monkeypatch,
        [
            listing(f"{p.brand_name} injection 100 ml", maker),
            listing(f"{p.brand_name} injection", "Another Firm"),
            listing(f"{p.brand_name} oral paste", maker),  # another form
            listing(f"{p.brand_name} for cattle", maker),  # the form is not stated
            listing(f"{p.brand_name} injection kit", maker),
            listing(f"{maker} injection", maker),
            listing(f"Holder for {p.brand_name}", maker),
        ],
    )
    FxRate.objects.create(currency="USD", usd_per_unit=1, as_of=timezone.now())
    FxRate.objects.create(currency="PKR", usd_per_unit=Decimal("0.0035"), as_of=timezone.now())
    assert shops.run()["Fixture shop"] == {"listings": 7, "matched": 1}
    row = prices()["shops"][0]
    assert row["converted"] == {"USD": "0.98", "PKR": "280.00"}
    assert row["url"].startswith("https://shop.example/products/")
    assert shops.run() == {}  # read again only after a week


def test_old_prices_and_switched_off_shops_are_hidden(shop):
    p = Product.objects.get(slug=SLUG)
    row = ShopPrice.objects.create(
        shop=shop, product=p, title="x", amount=5, url="https://shop.example/a",
        in_stock=True, seen_at=timezone.now(),
    )  # fmt: skip
    assert len(prices()["shops"]) == 1 and prices()["shops"][0]["converted"] == {"PKR": "5.00"}
    PriceShop.objects.update(enabled=False)
    assert prices()["shops"] == []
    PriceShop.objects.update(enabled=True)
    ShopPrice.objects.filter(pk=row.pk).update(seen_at=timezone.now() - timedelta(days=30))
    assert prices()["shops"] == []


def test_a_failed_read_keeps_the_last_prices(shop, monkeypatch):
    ShopPrice.objects.create(
        shop=shop, product=Product.objects.get(slug=SLUG), title="x", amount=5,
        url="https://shop.example/a", in_stock=True, seen_at=timezone.now(),
    )  # fmt: skip
    serve(monkeypatch, [], status=503)
    with pytest.raises(ValueError, match="503"):
        shops.run()
    assert ShopPrice.objects.count() == 1


def test_seeded_shops_start_switched_off_and_stay_as_staff_left_them():
    call_command("seed_reference")
    assert seed.load_price_shops() == len(seed.SHOPS)
    assert not PriceShop.objects.filter(enabled=True).exists()
    PriceShop.objects.update(enabled=True)
    assert seed.load_price_shops() == 0
    assert PriceShop.objects.filter(enabled=True).count() == len(seed.SHOPS)


def test_exchange_rates_are_stored_as_dollars_per_unit(monkeypatch):
    body = json.dumps(
        {
            "result": "success",
            "base_code": "USD",
            "time_last_update_unix": 1766620800,
            "rates": {"USD": 1, "PKR": 250, "INR": 80},
        }
    ).encode()
    monkeypatch.setattr(rates.safe_http, "fetch", lambda url, **kw: (200, body, {}))
    rates.refresh()
    assert FxRate.objects.get(currency="PKR").usd_per_unit == Decimal("0.004")
