"""Stock lists for local stores, and what visitors can find through them.

A store owner keeps their own list (quantities, prices, expiry). In return, and only when they agree
(`share_stock`), visitors can see which approved store has a medicine and its price. Quantities,
low-stock levels and expiry dates never leave the owner's own pages.
"""

import re
from datetime import timedelta

from django.db import transaction
from django.db.models import Case, Count, Exists, F, OuterRef, Q, When
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from apps.accounts.permissions import IsModerator
from apps.core.models import PUBLIC_STATUSES, AuditLog
from apps.core.schema import untyped_schema
from apps.core.text import normalize_name
from apps.core.throttling import UserThrottle
from apps.countries.models import Country
from apps.pharma.models import Product, ProductRegistration

from .models import ApprovalStatus, Retailer, RetailerKind, StockItem, brand_key

MAX_ITEMS = 5000
MAX_IMPORT = 500
MAX_QUANTITY = 1_000_000
PAGE_SIZE = 50
EXPIRY_NOTICE = timedelta(days=90)
PHONE = re.compile(r"^\+?[\d ()\-]{6,29}$")


class StoreThrottle(UserThrottle):
    scope = "store"


def _squash(value: str) -> str:
    """Single spaces, and no NUL: PostgreSQL refuses it (SQLite, used in tests, does not)."""
    return " ".join(value.replace("\0", "").split())


def _page(request) -> int:
    raw = request.query_params.get("page", "1")
    return max(int(raw), 1) if raw.isascii() and raw.isdigit() and len(raw) < 5 else 1


# ---------- public ----------


def _store(r: Retailer) -> dict:
    return {
        "id": r.pk,
        "name": r.name,
        "kind": r.kind,
        "kind_label": r.get_kind_display(),
        "country": r.country.iso2,
        "city": r.city,
        "address": r.address,
        "phone": r.phone,
        "website": r.website,
    }


def _public_stores():
    return Retailer.objects.filter(status=ApprovalStatus.APPROVED)


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def directory(request):
    """Approved stores and clinics, by country and city."""
    country = _squash(request.query_params.get("country", "")).upper()[:2]
    city = _squash(request.query_params.get("city", ""))[:100]
    kind = request.query_params.get("kind", "")
    cities: dict[tuple[str, str], dict] = {}
    for iso2, name, n in (
        _public_stores()
        .exclude(city="")
        .values_list("country__iso2", "city")
        .annotate(n=Count("pk"))
        .order_by("city")
    ):
        row = cities.setdefault((iso2, name.lower()), {"country": iso2, "city": name, "stores": 0})
        row["stores"] += n  # "lahore" and "Lahore" are one place
    qs = _public_stores().select_related("country")
    if country:
        qs = qs.filter(country__iso2=country)
    if city:
        qs = qs.filter(city__iexact=city)
    if kind == RetailerKind.CLINIC:
        qs = qs.filter(kind=kind)
    elif kind == "store":
        qs = qs.exclude(kind=RetailerKind.CLINIC)
    page = _page(request)
    rows = list(qs.order_by("city", "name", "pk")[(page - 1) * PAGE_SIZE : page * PAGE_SIZE + 1])
    return Response(
        {
            "results": [_store(r) for r in rows[:PAGE_SIZE]],
            "has_more": len(rows) > PAGE_SIZE,
            "cities": list(cities.values()),
        }
    )


def availability(*, product=None, q="", country="", city="") -> list[dict]:
    """Shared, recently counted stock. Never says how many are left."""
    items = StockItem.objects.visible().select_related("retailer__country", "product")
    if product is not None:
        items = items.filter(product=product)
    if q:
        items = items.filter(
            Q(brand__icontains=q)
            | Q(brand_key__contains=normalize_name(q) or q.lower())
            | Q(contains__icontains=q)
            | Q(product__generic__name__icontains=q)
        )
    if country:
        items = items.filter(retailer__country__iso2=country.upper())
    if city:
        items = items.filter(retailer__city__iexact=city)
    return [
        {
            "id": i.pk,
            "brand": i.brand,
            "contains": i.contains,
            "maker": i.maker,
            "pack": i.pack,
            "price": str(i.price) if i.price is not None else None,
            "currency": i.currency,
            "price_on": i.price_on,
            "counted_on": i.counted_at.date(),
            "product": i.product.slug if i.product_id and i.product.is_public else None,
            "store": _store(i.retailer),
        }
        # cheapest first, but never comparing one currency with another
        for i in items.order_by("currency", F("price").asc(nulls_last=True), "brand", "pk")[:100]
    ]


@untyped_schema
@api_view(["GET"])
@permission_classes([AllowAny])
def search(request):
    """Who has this medicine: `q` is a brand or an active ingredient."""
    q = _squash(request.query_params.get("q", ""))[:100]
    if len(q) < 2:
        return Response({"results": []})
    return Response(
        {
            "results": availability(
                q=q,
                country=_squash(request.query_params.get("country", ""))[:2],
                city=_squash(request.query_params.get("city", ""))[:100],
            )
        }
    )


# ---------- the owner's own store ----------


class StoreSerializer(serializers.ModelSerializer):
    country = serializers.SlugRelatedField(
        slug_field="iso2", queryset=Country.objects.filter(is_active=True)
    )
    currency = serializers.CharField(source="country.currency_code", read_only=True)
    city = serializers.CharField(max_length=100)

    class Meta:
        model = Retailer
        fields = (
            "id", "name", "kind", "country", "currency", "city", "address", "phone", "website",
            "share_stock", "status",
        )  # fmt: skip
        read_only_fields = ("status",)

    def validate_name(self, value):
        return _squash(value)

    def validate_city(self, value):
        return _squash(value)

    def validate_phone(self, value):
        if value and not PHONE.match(value):
            raise serializers.ValidationError("Use digits, spaces and a leading + only.")
        return value

    def validate_website(self, value):
        if value and not value.startswith("https://"):
            raise serializers.ValidationError("The address must start with https://")
        return value

    def update(self, obj, data):
        data.pop("country", None)  # prices on the list are in this country's currency
        # Staff approved what they read: a new name, type or link is read again before it is public.
        seen = any(f in data and data[f] != getattr(obj, f) for f in ("name", "kind", "website"))
        if seen and obj.status == ApprovalStatus.APPROVED:
            obj.status = ApprovalStatus.PENDING
        return super().update(obj, data)


def _mine(request) -> Retailer | None:
    return Retailer.objects.filter(owner=request.user).select_related("country").first()


def _my_store_or_404(request) -> Retailer:
    return get_object_or_404(Retailer.objects.select_related("country"), owner=request.user)


def _summary(store: Retailer) -> dict:
    today = timezone.localdate()
    return store.stock.aggregate(
        items=Count("pk"),
        low=Count("pk", filter=Q(quantity__lte=F("low_at"))),
        expiring=Count("pk", filter=Q(expires_on__lte=today + EXPIRY_NOTICE)),
        unmatched=Count("pk", filter=Q(product__isnull=True)),
    ) | {"visible": StockItem.objects.visible().filter(retailer=store).count()}


@untyped_schema
@api_view(["GET", "POST", "PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
@throttle_classes([StoreThrottle])
def my_store(request):
    store = _mine(request)
    if request.method == "POST":
        if store:
            return Response({"detail": "This account already has a store."}, status=409)
        s = StoreSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            store, created = Retailer.objects.get_or_create(
                owner=request.user, defaults=s.validated_data
            )
        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response({"store": StoreSerializer(store).data, **_summary(store)}, status=code)
    if request.method == "PATCH":
        store = _my_store_or_404(request)
        s = StoreSerializer(store, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        store = s.save()
    if request.method == "DELETE":
        _my_store_or_404(request).delete()  # the public listing and the stock list go together
        return Response(status=status.HTTP_204_NO_CONTENT)
    if store is None:
        return Response({"store": None})
    return Response({"store": StoreSerializer(store).data, **_summary(store)})


@untyped_schema
@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([StoreThrottle])
def confirm_counts(request):
    """The owner looked at the whole list and it is right: it counts as counted today."""
    store = _my_store_or_404(request)
    store.stock.update(counted_at=timezone.now(), updated_at=timezone.now())
    return Response(_summary(store))


class ItemSerializer(serializers.ModelSerializer):
    product = serializers.SlugRelatedField(
        slug_field="slug", queryset=Product.objects.listed(), allow_null=True, required=False
    )
    quantity = serializers.IntegerField(min_value=0, max_value=MAX_QUANTITY, default=0)
    low_at = serializers.IntegerField(min_value=0, max_value=MAX_QUANTITY, default=0)

    class Meta:
        model = StockItem
        fields = (
            "id", "product", "brand", "contains", "maker", "pack", "quantity", "low_at", "price",
            "currency", "price_on", "expires_on", "shared", "counted_at",
        )  # fmt: skip
        read_only_fields = ("currency", "price_on", "counted_at")
        extra_kwargs = {"price": {"min_value": 0}}

    def validate_brand(self, value):
        return _squash(value)

    def validate_pack(self, value):
        return _squash(value)

    def validate_price(self, value):
        return value or None  # 0 means "no price given"


class ImportRow(ItemSerializer):
    """A pasted row: matched to the catalogue by name afterwards, in one query."""

    product = None

    class Meta(ItemSerializer.Meta):
        fields = tuple(f for f in ItemSerializer.Meta.fields if f != "product")


def match_products(names, country) -> dict[str, int]:
    """{brand key: product id} for names that fit exactly one listed product of this country.
    A name shared by two products is left for a person, never guessed."""
    keys = {brand_key(n) for n in names}
    found: dict[str, set[int]] = {}
    rows = (
        Product.objects.listed()
        .filter(Q(registrations__country=country) | Q(manufacturer__country=country))
        .filter(normalized_brand_name__in=keys)
        .values_list("normalized_brand_name", "pk")
    )
    for key, pk in rows:
        found.setdefault(key, set()).add(pk)
    return {k: next(iter(v)) for k, v in found.items() if len(v) == 1}


def _stamp(item: StockItem, data: dict, store: Retailer) -> None:
    """Dates that belong to a changed price or a new count."""
    item.currency = store.country.currency_code
    if "price" in data and (item.pk is None or data["price"] != item.price):
        item.price_on = timezone.localdate() if data["price"] else None
    if "quantity" in data:
        item.counted_at = timezone.now()
    for k, v in data.items():
        setattr(item, k, v)


def _duplicate(store, item) -> bool:
    return (
        store.stock.filter(brand_key=brand_key(item.brand), pack=item.pack)
        .exclude(pk=item.pk)
        .exists()
    )


DUPLICATE = {"brand": ["This medicine and pack is already on your list."]}


@untyped_schema
@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([StoreThrottle])
def items(request):
    store = _my_store_or_404(request)
    if request.method == "POST":
        s = ItemSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        if store.stock.count() >= MAX_ITEMS:
            return Response({"detail": f"A list holds up to {MAX_ITEMS} lines."}, status=400)
        item = StockItem(retailer=store)
        _stamp(item, s.validated_data, store)
        if not item.product_id:
            item.product_id = match_products([item.brand], store.country).get(brand_key(item.brand))
        if _duplicate(store, item):
            return Response(DUPLICATE, status=status.HTTP_400_BAD_REQUEST)
        item.save()
        return Response(ItemSerializer(item).data, status=status.HTTP_201_CREATED)

    qs = store.stock.select_related("product")
    view = request.query_params.get("view")
    if view == "low":
        qs = qs.low()
    elif view == "expiring":
        qs = qs.filter(expires_on__lte=timezone.localdate() + EXPIRY_NOTICE).order_by("expires_on")
    if q := _squash(request.query_params.get("q", ""))[:100]:
        qs = qs.filter(Q(brand__icontains=q) | Q(contains__icontains=q) | Q(maker__icontains=q))
    page = _page(request)
    rows = list(qs[(page - 1) * PAGE_SIZE : page * PAGE_SIZE + 1])
    return Response(
        {
            "results": ItemSerializer(rows[:PAGE_SIZE], many=True).data,
            "has_more": len(rows) > PAGE_SIZE,
        }
    )


@untyped_schema
@api_view(["PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
@throttle_classes([StoreThrottle])
def item(request, pk):
    store = _my_store_or_404(request)
    obj = get_object_or_404(StockItem.objects.select_related("product"), pk=pk, retailer=store)
    if request.method == "DELETE":
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    s = ItemSerializer(obj, data=request.data, partial=True)
    s.is_valid(raise_exception=True)
    renamed = brand_key(s.validated_data.get("brand", obj.brand)) != obj.brand_key
    _stamp(obj, s.validated_data, store)
    if renamed and "product" not in s.validated_data:
        obj.product_id = match_products([obj.brand], store.country).get(brand_key(obj.brand))
    if _duplicate(store, obj):
        return Response(DUPLICATE, status=status.HTTP_400_BAD_REQUEST)
    obj.save()
    return Response(ItemSerializer(obj).data)


@untyped_schema
@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([StoreThrottle])
def move(request, pk):
    """Sold (`change` below 0) or received (above 0)."""
    store = _my_store_or_404(request)
    change = request.data.get("change")
    if isinstance(change, bool) or not isinstance(change, int) or not change:
        return Response({"detail": "Give a whole number."}, status=400)
    with transaction.atomic():
        obj = get_object_or_404(StockItem.objects.select_for_update(), pk=pk, retailer=store)
        if not 0 <= obj.quantity + change <= MAX_QUANTITY:
            return Response({"detail": f"Only {obj.quantity} left on your list."}, status=400)
        obj.quantity += change
        obj.counted_at = timezone.now()
        obj.save(update_fields=["quantity", "counted_at", "updated_at"])
    return Response(ItemSerializer(obj).data)


@untyped_schema
@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([StoreThrottle])
def import_items(request):
    """Rows pasted from a spreadsheet. A line already on the list (same name and pack) is updated,
    and a column the paste leaves out keeps its value. One bad row and nothing is saved."""
    store = _my_store_or_404(request)
    rows = request.data.get("rows")
    if not isinstance(rows, list) or not 0 < len(rows) <= MAX_IMPORT:
        return Response({"detail": f"Send 1 to {MAX_IMPORT} rows at a time."}, status=400)
    clean, errors = [], []
    for n, row in enumerate(rows, start=1):
        s = ImportRow(data=row)
        if s.is_valid():
            given = {k: v for k, v in s.validated_data.items() if k in row}
            clean.append(given)
        else:
            field, messages = next(iter(s.errors.items()))
            errors.append(f"Row {n}, {field}: {messages[0]}")
    if errors:
        more = f" and {len(errors) - 5} more" if len(errors) > 5 else ""
        return Response({"detail": " ".join(errors[:5]) + more}, status=400)
    with transaction.atomic():
        Retailer.objects.select_for_update().get(pk=store.pk)  # one import at a time
        have = {(i.brand_key, i.pack): i for i in store.stock.all()}
        matches = match_products([r["brand"] for r in clean], store.country)
        new, changed = {}, {}
        for r in clean:
            key = (brand_key(r["brand"]), r.get("pack", ""))
            obj = have.get(key) or new.get(key)
            if obj is None:
                obj = new[key] = StockItem(
                    retailer=store, brand_key=key[0], product_id=matches.get(key[0])
                )
            elif obj.pk:
                changed[obj.pk] = obj
            _stamp(obj, r, store)
        if len(have) + len(new) > MAX_ITEMS:
            return Response({"detail": f"A list holds up to {MAX_ITEMS} lines."}, status=400)
        StockItem.objects.bulk_create(new.values())
        now = timezone.now()
        for obj in changed.values():
            obj.updated_at = now
        StockItem.objects.bulk_update(
            changed.values(),
            ["brand", "contains", "maker", "quantity", "low_at", "price", "currency", "price_on",
             "expires_on", "shared", "counted_at", "updated_at"],
            batch_size=200,
        )  # fmt: skip
    return Response({"added": len(new), "updated": len(changed), **_summary(store)})


@untyped_schema
@api_view(["GET"])
@permission_classes([IsAuthenticated])
@throttle_classes([StoreThrottle])
def suggest(request):
    """Catalogue products while the owner types a name. Not the public search: a half-typed name
    must not be logged as a failed search. The same name is often registered in several countries:
    the store's own country (staff name one) comes first."""
    q = normalize_name(request.query_params.get("q", "")[:100])
    if len(q) < 2:
        return Response({"results": []})
    store = _mine(request)
    country = _squash(request.query_params.get("country", "")).upper()[:2] or (
        store.country.iso2 if store else ""
    )
    registered = ProductRegistration.objects.filter(
        product=OuterRef("pk"), country__iso2=country, review_status__in=PUBLIC_STATUSES
    )
    products = (
        Product.objects.listed()
        .filter(normalized_brand_name__contains=q)
        .annotate(
            local=Case(
                When(Exists(registered) | Q(manufacturer__country__iso2=country), then=0),
                default=1,
            )
        )
        .select_related("generic", "manufacturer")
        .order_by("local", "brand_name", "pk")[:8]
    )
    return Response(
        {
            "results": [
                {
                    "slug": p.slug,
                    "name": p.brand_name,
                    "generic": p.generic.name,
                    "manufacturer": p.manufacturer.name,
                }
                for p in products
            ]
        }
    )


# ---------- staff ----------


@untyped_schema
@api_view(["GET"])
@permission_classes([IsModerator])
def unmatched_brands(request):
    """Brands stores really sell that the catalogue does not know yet, most widespread first."""
    rows = (
        StockItem.objects.filter(product__isnull=True)
        .values("brand_key", "retailer__country__iso2")
        .annotate(stores=Count("retailer", distinct=True))
        .order_by("-stores", "brand_key")[:200]
    )
    keys = {(r["brand_key"], r["retailer__country__iso2"]) for r in rows}
    sample = {}
    for i in StockItem.objects.filter(
        product__isnull=True, brand_key__in={k for k, _ in keys}
    ).select_related("retailer__country"):
        key = (i.brand_key, i.retailer.country.iso2)
        best = sample.get(key)
        if best is None or len(i.contains + i.maker) > len(best.contains + best.maker):
            sample[key] = i  # the fullest description helps to match it
    return Response(
        {
            "results": [
                {
                    "id": f"{r['retailer__country__iso2']}:{r['brand_key']}",
                    "brand_key": r["brand_key"],
                    "country": r["retailer__country__iso2"],
                    "stores": r["stores"],
                    "brand": s.brand,
                    "contains": s.contains,
                    "maker": s.maker,
                    "pack": s.pack,
                }
                for r in rows
                if (s := sample.get((r["brand_key"], r["retailer__country__iso2"])))
            ]
        }
    )


@untyped_schema
@api_view(["POST"])
@permission_classes([IsModerator])
def match_brand(request):
    """Link every store's lines of one brand, in one country, to a catalogue product."""
    product = get_object_or_404(
        Product.objects.listed(), slug=str(request.data.get("product", ""))[:50]
    )
    key = str(request.data.get("brand_key", ""))
    country = str(request.data.get("country", ""))[:2]
    n = StockItem.objects.filter(
        product__isnull=True, brand_key=key, retailer__country__iso2=country
    ).update(product=product, updated_at=timezone.now())
    if not n:
        return Response({"detail": "No unmatched lines with this name."}, status=404)
    AuditLog.objects.create(
        actor=request.user, action="store_brand_matched", object_type=product._meta.label,
        object_id=str(product.pk), after={"brand": key, "country": country, "lines": n},
    )  # fmt: skip
    return Response({"matched": n, "product": product.slug})
