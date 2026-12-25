from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone
from simple_history.models import HistoricalRecords

from apps.core.models import TimeStampedModel
from apps.core.text import normalize_name

STOCK_STALE_AFTER = timedelta(days=14)
MAX_GLB_BYTES = (
    3 * 1024 * 1024
)  # base64 of this fits the 4 MB request cap and Vercel's 4.5 MB limit


class ApprovalStatus(models.TextChoices):
    PENDING = "pending", "Pending review"
    APPROVED = "approved", "Approved"
    PAUSED = "paused", "Paused"
    REMOVED = "removed", "Removed"


# ---------- retailers and offers ----------


class RetailerKind(models.TextChoices):
    ONLINE = "online", "Online shop"
    OFFLINE = "offline", "Physical store"
    BOTH = "both", "Online and physical"
    CLINIC = "clinic", "Vet or clinic"


class Retailer(TimeStampedModel):
    name = models.CharField(max_length=160)
    country = models.ForeignKey("countries.Country", on_delete=models.PROTECT, related_name="+")
    city = models.CharField(max_length=100, blank=True)
    kind = models.CharField(max_length=8, choices=RetailerKind.choices)
    website = models.URLField(blank=True)
    status = models.CharField(
        max_length=10, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="retailers",
    )  # fmt: skip
    integrates_stock = models.BooleanField(
        default=False, help_text="Retailer syncs stock itself; otherwise staff confirm manually"
    )
    address = models.CharField(max_length=200, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    share_stock = models.BooleanField(
        default=False,
        help_text="The owner agreed to show visitors what is available and its price",
    )

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["owner"],
                condition=models.Q(owner__isnull=False),
                name="one_store_per_account",
            )
        ]

    def __str__(self):
        return self.name


class StockState(models.TextChoices):
    IN_STOCK = "in_stock", "In stock"
    OUT = "out_of_stock", "Out of stock"
    LIMITED = "limited", "Limited"
    UNKNOWN = "unknown", "Unknown"


class RetailerOffer(TimeStampedModel):
    retailer = models.ForeignKey(Retailer, on_delete=models.CASCADE, related_name="offers")
    pack = models.ForeignKey("pharma.ProductPack", on_delete=models.CASCADE, related_name="+")
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3)
    price_observed_on = models.DateField()
    stock_state = models.CharField(
        max_length=14, choices=StockState.choices, default=StockState.UNKNOWN
    )
    stock_checked_at = models.DateTimeField(null=True, blank=True)
    listing_url = models.URLField(blank=True)
    tax_shipping_note = models.CharField(max_length=200, blank=True)
    status = models.CharField(
        max_length=10, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING
    )
    verified = models.BooleanField(default=False)
    history = HistoricalRecords()

    class Meta:
        ordering = ["amount"]
        constraints = [
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="offer_amount_positive"),
            models.UniqueConstraint(
                fields=["retailer", "pack"], name="one_offer_per_retailer_pack"
            ),
        ]

    def clean(self):
        self.currency = (self.currency or "").upper()
        if len(self.currency) != 3 or not self.currency.isalpha():
            raise ValidationError("Currency must be a 3-letter ISO 4217 code.")
        if self.listing_url and not self.listing_url.startswith("https://"):
            raise ValidationError("Listing links must use https.")
        if self.stock_state != StockState.UNKNOWN and not self.stock_checked_at:
            raise ValidationError("Record when the stock was checked, or leave it Unknown.")

    @property
    def effective_stock(self) -> str:
        """Never claims stock that was not recently confirmed."""
        if self.stock_state == StockState.UNKNOWN or not self.stock_checked_at:
            return StockState.UNKNOWN
        if timezone.now() - self.stock_checked_at > STOCK_STALE_AFTER:
            return StockState.UNKNOWN
        return self.stock_state


class StockItemQuerySet(models.QuerySet):
    def visible(self):
        """What visitors may see: shared by an approved store, in stock, in date, counted lately."""
        return self.filter(
            models.Q(expires_on__isnull=True) | models.Q(expires_on__gt=timezone.localdate()),
            retailer__status=ApprovalStatus.APPROVED,
            retailer__share_stock=True,
            shared=True,
            quantity__gt=0,
            counted_at__gte=timezone.now() - STOCK_STALE_AFTER,
        )

    def low(self):
        return self.filter(quantity__lte=models.F("low_at"))


class StockItem(TimeStampedModel):
    """One line of a store's own stock list. The quantity is private to the store; visitors see at
    most that the item is available, its price and when it was counted."""

    retailer = models.ForeignKey(Retailer, on_delete=models.CASCADE, related_name="stock")
    product = models.ForeignKey(
        "pharma.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="+",
        help_text="The catalogue record of this brand, once matched",
    )  # fmt: skip
    brand = models.CharField(max_length=200)  # as long as a catalogue brand name
    brand_key = models.CharField(max_length=200, editable=False, db_index=True)
    contains = models.CharField(max_length=200, blank=True, help_text="Active ingredient")
    maker = models.CharField(max_length=160, blank=True)
    pack = models.CharField(max_length=80, blank=True)
    quantity = models.PositiveIntegerField(default=0)
    low_at = models.PositiveIntegerField(default=0, help_text="Running short at this quantity")
    price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    currency = models.CharField(max_length=3)
    price_on = models.DateField(null=True, blank=True)
    expires_on = models.DateField(null=True, blank=True)
    shared = models.BooleanField(default=True)
    counted_at = models.DateTimeField(default=timezone.now)

    objects = StockItemQuerySet.as_manager()

    class Meta:
        ordering = ["brand", "pack", "pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["retailer", "brand_key", "pack"], name="one_line_per_brand_and_pack"
            ),
            models.CheckConstraint(
                condition=models.Q(price__isnull=True) | models.Q(price__gt=0),
                name="stock_price_positive",
            ),
        ]

    def __str__(self):
        return f"{self.brand} {self.pack}".strip()

    def save(self, *args, **kwargs):
        self.brand_key = brand_key(self.brand)
        super().save(*args, **kwargs)


def brand_key(name: str) -> str:
    """Two spellings of a name compare equal. A name in another script keeps its own letters."""
    return (normalize_name(name) or " ".join(name.lower().split()))[:200]


class FxRate(TimeStampedModel):
    """Indicative rate, refreshed daily from a named public source (apps/pricing/rates.py)."""

    currency = models.CharField(max_length=3, unique=True)
    usd_per_unit = models.DecimalField(max_digits=18, decimal_places=8)
    as_of = models.DateTimeField()
    source_note = models.CharField(max_length=200, help_text="Where the rate came from")

    def clean(self):
        self.currency = (self.currency or "").upper()
        if len(self.currency) != 3 or not self.currency.isalpha():
            raise ValidationError("Currency must be a 3-letter ISO 4217 code.")
        if self.usd_per_unit is not None and self.usd_per_unit <= Decimal("0"):
            raise ValidationError("The rate must be positive.")

    def __str__(self):
        return f"{self.currency} @ {self.as_of:%Y-%m-%d}"


# ---------- 3D catalogs ----------


class Supplier(TimeStampedModel):
    name = models.CharField(max_length=160)
    description = models.TextField(blank=True)
    country = models.ForeignKey(
        "countries.Country", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    website = models.URLField(blank=True)
    status = models.CharField(
        max_length=10, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING
    )
    owner = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="supplier"
    )

    def __str__(self):
        return self.name


def validate_glb(data: bytes) -> None:
    """Structural check of a binary glTF 2.0 file. This is validation, not a malware scan."""
    if len(data) > MAX_GLB_BYTES:
        raise ValidationError(f"The file is larger than {MAX_GLB_BYTES // 1024 // 1024} MB.")
    if len(data) < 20 or data[:4] != b"glTF":
        raise ValidationError("Not a GLB file.")
    version = int.from_bytes(data[4:8], "little")
    length = int.from_bytes(data[8:12], "little")
    if version != 2 or length != len(data):
        raise ValidationError("Unsupported or corrupted GLB (needs glTF 2.0 with a valid length).")
    if data[16:20] != b"JSON":
        raise ValidationError("The GLB's first chunk must be JSON.")


class CatalogQuerySet(models.QuerySet):
    def public(self):
        return self.filter(
            models.Q(supplier__isnull=True) | models.Q(supplier__status=ApprovalStatus.APPROVED),
            status=ApprovalStatus.APPROVED,
        )


class Catalog3D(TimeStampedModel):
    supplier = models.ForeignKey(
        Supplier, null=True, blank=True, on_delete=models.CASCADE, related_name="catalogs",
        help_text="Empty for a guide model added by the VetSphere team",
    )  # fmt: skip
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True)
    collection = models.CharField(max_length=100, blank=True)
    product = models.ForeignKey(
        "pharma.Product", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    asset = models.BinaryField(editable=False, null=True)
    asset_size = models.PositiveIntegerField(default=0, editable=False)
    fallback_image_path = models.CharField(
        max_length=200, blank=True, help_text="Same-site image path, e.g. /images/x.png"
    )
    rights_confirmed = models.BooleanField(
        default=False, help_text="Supplier confirms it owns or may license the asset"
    )
    credit = models.CharField(max_length=200, blank=True, help_text="Author and licence")
    credit_url = models.URLField(max_length=500, blank=True)
    price_amount = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    price_currency = models.CharField(max_length=3, blank=True)
    sha256 = models.CharField(max_length=64, blank=True, editable=False)
    scan_status = models.CharField(max_length=10, default="pending", editable=False)
    scan_detail = models.CharField(max_length=300, blank=True, editable=False)
    scanned_at = models.DateTimeField(null=True, blank=True, editable=False)
    status = models.CharField(
        max_length=10, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING
    )
    reject_reason = models.CharField(max_length=300, blank=True)

    objects = CatalogQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title

    def clean(self):
        if self.fallback_image_path and not (
            self.fallback_image_path.startswith("/") and "//" not in self.fallback_image_path
        ):
            raise ValidationError("The fallback image must be a same-site path starting with /.")
        self.price_currency = (self.price_currency or "").upper()
        if bool(self.price_amount) != bool(self.price_currency):
            raise ValidationError("Give both a price and its currency, or neither.")
        if self.price_amount is not None and self.price_amount <= 0:
            raise ValidationError("The price must be positive.")
        if self.status == ApprovalStatus.APPROVED:
            if not self.rights_confirmed:
                raise ValidationError("Asset rights must be confirmed before approval.")
            if self.asset_size and self.scan_status != "clean":
                raise ValidationError(
                    f"The upload scan result is '{self.scan_status}'; it must be clean to approve."
                )


class PlanKind(models.TextChoices):
    ONE_TIME = "one_time", "One-time catalog purchase"
    SUBSCRIPTION = "subscription", "Supplier subscription"
    LISTING = "listing", "Paid listing"


class CatalogPlan(TimeStampedModel):
    """A commercial plan. Prices are shown, but no payment is taken until payments are enabled."""

    name = models.CharField(max_length=100)
    kind = models.CharField(max_length=12, choices=PlanKind.choices)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3)
    description = models.CharField(max_length=300, blank=True)
    active = models.BooleanField(default=False)

    def clean(self):
        self.currency = (self.currency or "").upper()
        if len(self.currency) != 3 or not self.currency.isalpha():
            raise ValidationError("Currency must be a 3-letter ISO 4217 code.")

    def __str__(self):
        return self.name


class LeadStatus(models.TextChoices):
    NEW = "new", "New"
    CONTACTED = "contacted", "Contacted"
    CLOSED = "closed", "Closed"


class Lead(TimeStampedModel):
    """A seller or buyer enquiry. This is the only 'purchase' path until payments are approved."""

    name = models.CharField(max_length=120)
    email = models.EmailField()
    company = models.CharField(max_length=160, blank=True)
    plan = models.ForeignKey(CatalogPlan, null=True, blank=True, on_delete=models.SET_NULL)
    catalog = models.ForeignKey(Catalog3D, null=True, blank=True, on_delete=models.SET_NULL)
    message = models.CharField(max_length=1000, blank=True)
    status = models.CharField(max_length=10, choices=LeadStatus.choices, default=LeadStatus.NEW)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} <{self.email}>"
