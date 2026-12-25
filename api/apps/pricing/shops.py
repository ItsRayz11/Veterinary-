"""Prices online shops publish themselves, matched to our products with a link back.

Only the shop's name for the listing, its price and its address are kept. A listing is matched only
when it starts with a brand we hold, the maker agrees and both state the same dosage form;
anything doubtful is left out, because a wrong price is worse than none.
"""

import json
import re
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.automation import safe_http
from apps.core.text import normalize_name
from apps.marketplace.models import FxRate
from apps.pharma.models import Product

from .models import PriceShop, ShopPrice
from .rates import CREDIT

READ_EVERY = timedelta(days=7)
HIDE_AFTER = timedelta(days=21)  # a price nobody has seen lately is not shown
PAGE_SIZE = 250
MAX_PAGES = 80
MIN_BRAND = 5  # letters; shorter names match by accident
SIMILAR = 5
COMPANY_WORDS = frozenset(
    "inc llc ltd limited co corp corporation company animal health pet pets veterinary vet us usa "
    "pharma pharmaceutical pharmaceuticals laboratories labs products the and of international "
    "north america pvt private brand".split()
)
FORMS = {
    "injection": r"inject\w*",
    "tablet": r"tablets?|caplets?|chewables?|chews?",
    "capsule": r"capsules?",
    "paste": r"paste",
    "gel": r"gel",
    "topical": r"pour on|spot on|topical",
    "shampoo": r"shampoo",
    "powder": r"powder|soluble",
    "block": r"block",
    "feed": r"pellets?|medicated feed|premix|crumbles?",
    "spray": r"spray",
    "ointment": r"ointment|cream",
    "drench": r"drench|oral solution",
    "suspension": r"suspension",
}
# A set that contains the medicine is not priced as the medicine.
BUNDLE = re.compile(r"\b(?:kits?|bundles?|combo|guns?|applicators?|refills?|holders?)\b")
FORM_RES = {k: re.compile(rf"\b(?:{v})\b") for k, v in FORMS.items()}


def _forms(text: str) -> set[str]:
    text = normalize_name(text)
    return {k for k, r in FORM_RES.items() if r.search(text)}


def _maker_words(name: str) -> set[str]:
    return {w for w in normalize_name(name).split() if w not in COMPANY_WORDS and len(w) > 2}


class Matcher:
    """Finds the product a listing is for among the products listed in the shop's country."""

    def __init__(self, country):
        self.by_brand: dict[str, list[tuple[int, set[str], set[str]]]] = {}
        rows = Product.objects.listed().filter(registrations__country=country).distinct()
        for p in rows.select_related("manufacturer", "marketing_holder"):
            key = p.normalized_brand_name
            if len(key.replace(" ", "")) < MIN_BRAND:
                continue
            makers = _maker_words(p.manufacturer.name)
            if set(key.split()) <= makers | COMPANY_WORDS:
                continue  # the company's own name starts the title of everything it sells
            if p.marketing_holder:
                makers |= _maker_words(p.marketing_holder.name)
            forms = _forms(f"{p.brand_name} {p.description}")
            self.by_brand.setdefault(key, []).append((p.pk, makers, forms))
        self.longest = max((len(k.split()) for k in self.by_brand), default=0)

    def find(self, title: str, vendor: str) -> int | None:
        words = normalize_name(title).split()
        if BUNDLE.search(" ".join(words)):
            return None
        for n in range(min(self.longest, len(words)), 0, -1):
            candidates = self.by_brand.get(" ".join(words[:n]))
            if not candidates:
                continue
            stated, maker = _forms(title), _maker_words(vendor)
            fits = [
                pk
                for pk, makers, forms in candidates
                if maker & makers
                and stated & forms
                and ("injection" in stated) == ("injection" in forms)
            ]
            return fits[0] if len(fits) == 1 else None  # the longest brand name decides
        return None


def _listings(shop: PriceShop):
    base = shop.base_url.rstrip("/")
    if not safe_http.allowed_by_robots(f"{base}/products.json"):
        raise ValueError("robots.txt does not allow reading the price list")
    for page in range(1, MAX_PAGES + 1):
        status, body, _ = safe_http.fetch(
            f"{base}/products.json?limit={PAGE_SIZE}&page={page}", max_bytes=15_000_000, timeout=30
        )
        if status != 200:
            raise ValueError(f"HTTP {status} on page {page}")
        rows = json.loads(body).get("products", [])
        yield from rows
        if len(rows) < PAGE_SIZE:
            return


def _price(item: dict) -> tuple[Decimal, bool] | None:
    """The lowest price among the listing's sizes, in-stock sizes first."""
    prices = []
    for v in item.get("variants", []):
        try:
            amount = Decimal(str(v.get("price")))
        except InvalidOperation:
            continue
        if amount.is_finite() and amount > 0:
            prices.append((not v.get("available"), amount))
    if not prices:
        return None
    sold_out, amount = min(prices)
    return amount, not sold_out


def read_shop(shop: PriceShop) -> dict:
    """Replace the shop's prices with today's. A failed read keeps the old ones until they age."""
    now, matcher = timezone.now(), Matcher(shop.country)
    base = shop.base_url.rstrip("/")
    seen, rows = 0, {}
    for item in _listings(shop):
        seen += 1
        if shop.categories and item.get("product_type") not in shop.categories:
            continue
        price, handle = _price(item), item.get("handle", "")
        title = " ".join(str(item.get("title", "")).split())[:250]
        pk = matcher.find(title, str(item.get("vendor", ""))) if price and handle else None
        url = f"{base}/products/{handle}"
        if pk and len(url) <= 500:
            rows[url] = ShopPrice(
                shop=shop, product_id=pk, title=title, url=url,
                amount=price[0], in_stock=price[1], seen_at=now,
            )  # fmt: skip
    if not seen:
        raise ValueError("the shop returned an empty list")
    with transaction.atomic():
        shop.prices.all().delete()
        ShopPrice.objects.bulk_create(rows.values())
    return {"listings": seen, "matched": len(rows)}


def run(force: bool = False) -> dict:
    out, failed = {}, []
    for shop in PriceShop.objects.filter(enabled=True).select_related("country"):
        if not force and shop.last_run_at and timezone.now() - shop.last_run_at < READ_EVERY:
            continue
        try:
            out[shop.name] = read_shop(shop)
            shop.last_result = "{matched} of {listings} listings matched".format(**out[shop.name])
        except Exception as exc:  # noqa: BLE001 - one shop must not stop the others
            failed.append(shop.name)
            shop.last_result = f"Failed: {exc}"[:300]
            out[shop.name] = shop.last_result
        shop.last_run_at = timezone.now()
        shop.save(update_fields=["last_run_at", "last_result", "updated_at"])
    if failed:
        raise ValueError("; ".join(f"{n}: {out[n]}" for n in failed))
    return out


# ---------- public ----------


def converted(amount: Decimal, currency: str, rates: dict[str, FxRate]) -> dict[str, str]:
    """The amount in each display currency; one without a rate is left out."""
    out = {}
    for code in settings.PRICE_DISPLAY_CURRENCIES:
        if code == currency:
            out[code] = f"{amount:.2f}"
        elif currency in rates and code in rates:
            value = amount * rates[currency].usd_per_unit / rates[code].usd_per_unit
            out[code] = f"{value:.2f}"
    return out


def for_product(product: Product) -> dict:
    """Shop prices of this product and, as a guide, of other brands of the same medicine."""
    rates = {r.currency: r for r in FxRate.objects.all()}
    fresh = ShopPrice.objects.filter(
        seen_at__gte=timezone.now() - HIDE_AFTER, shop__enabled=True
    ).select_related("shop__country", "product")
    others = (
        fresh.filter(product__in=Product.objects.listed().filter(generic=product.generic_id))
        .exclude(product=product)
        .order_by("amount")[:SIMILAR]
    )

    def row(p: ShopPrice) -> dict:
        return {
            "title": p.title,
            "brand": p.product.brand_name,
            "product": p.product.slug,
            "shop": p.shop.name,
            "country": p.shop.country.iso2,
            "currency": p.shop.currency,
            "amount": str(p.amount),
            "converted": converted(p.amount, p.shop.currency, rates),
            "in_stock": p.in_stock,
            "url": p.url,
            "seen_on": p.seen_at.date(),
        }

    return {
        "shops": [row(p) for p in fresh.filter(product=product)[:20]],
        "similar": [row(p) for p in others],
        "display_currencies": settings.PRICE_DISPLAY_CURRENCIES,
        "rates": {"as_of": min(r.as_of for r in rates.values()), **CREDIT} if rates else None,
    }
