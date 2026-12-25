"""Re-read the stored composition text of DRAP products and correct wrongly split ingredients.

    python manage.py fix_drap_compositions            # preview
    python manage.py fix_drap_compositions --apply

Each product keeps the register's own composition text, so nothing is downloaded or guessed: the
text is parsed again with the current rules, and only products whose result differs are changed.
Products move to the right drug; a drug left with nothing attached is archived, not deleted.
Records a veterinarian signed off are never touched. Safe to run twice.
"""

from decimal import Decimal

from django.contrib.contenttypes.models import ContentType
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.clinical.models import ClinicalNote, DoseRegimen
from apps.core.models import SIGNED_OFF_STATUSES, AuditLog, ReviewStatus
from apps.core.text import normalize_name
from apps.ingestion.adapters import drap
from apps.ingestion.services import find_generic, import_user
from apps.pharma.models import Generic, Ingredient, Product, ProductIngredient
from apps.sources.models import SourceLink
from apps.units.models import Unit

STATED = "Composition as stated by the source: "


def _stated(product: Product) -> str:
    text = product.description.split(STATED, 1)[1].split("\n\n", 1)[0]
    return text.replace(" | ", "\n")


def _key(name, value, unit, per_value, per_unit):
    return normalize_name(name), Decimal(value).normalize(), unit, Decimal(per_value), per_unit


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")

    @transaction.atomic
    def handle(self, *args, **opts):
        self.units = {u.code: u for u in Unit.objects.all()}
        products = (
            Product.objects.filter(
                description__startswith=drap.SOURCE_NOTE, description__contains=STATED
            )
            .exclude(review_status__in=SIGNED_OFF_STATUSES)
            .select_related("generic")
            .prefetch_related(
                "ingredients__ingredient",
                "ingredients__strength_unit",
                "ingredients__per_unit",
            )
            .order_by("pk")
        )
        changed = 0
        for product in products:
            comp = drap.parse_composition(_stated(product))
            names = [i["name"] for i in comp["ingredients"]] + comp["unparsed"]
            if not names:
                continue
            name = drap.generic_name_for(names)
            wanted = {}
            for i in comp["ingredients"]:  # the import, too, keeps the first of a repeated name
                wanted.setdefault(
                    normalize_name(i["name"]),
                    (i["name"], i["value"], i["unit"], comp["per_value"], comp["per_unit"]),
                )
            current = {
                _key(
                    r.ingredient.name,
                    r.strength_value,
                    r.strength_unit.code,
                    r.per_value,
                    r.per_unit.code if r.per_unit else None,
                )
                for r in product.ingredients.all()
            }
            same_name = normalize_name(name) == product.generic.normalized_name
            if same_name and current == {_key(*w) for w in wanted.values()}:
                continue
            changed += 1
            self.stdout.write(f"{product.slug}: {product.generic.name} -> {name}")
            for w in wanted.values():
                self.stdout.write(f"    {w[0]} {w[1]} {w[2]} per {w[3]} {w[4] or 'unit'}")
            if opts["apply"]:
                self._correct(product, name, list(wanted.values()))
        verb = "corrected" if opts["apply"] else "would be corrected (preview, nothing written)"
        self.stdout.write(self.style.SUCCESS(f"{changed} product(s) {verb}."))

    def _correct(self, product: Product, name: str, wanted: list[tuple]) -> None:
        old = product.generic
        before = {
            "generic": old.name,
            "ingredients": [str(i) for i in product.ingredients.all()],
        }
        ingredients = [
            Ingredient.objects.get_or_create(
                normalized_name=normalize_name(w[0]), defaults={"name": w[0]}
            )[0]
            for w in wanted
        ]
        generic = find_generic(name)
        if generic is None:
            generic = Generic.objects.create(
                name=name,
                review_status=old.review_status,
                reviewed_by=old.reviewed_by,
                reviewed_at=old.reviewed_at,
            )
            generic.ingredients.set(ingredients)
            ct = ContentType.objects.get_for_model(Generic)
            for link in SourceLink.objects.filter(content_type=ct, object_id=old.pk):
                SourceLink.objects.create(source=link.source, target=generic, locator=link.locator)
        product.generic = generic
        product.save(update_fields=["generic", "updated_at"])
        product.ingredients.all().delete()
        for ingredient, (_, value, unit, per_value, per_unit) in zip(
            ingredients, wanted, strict=True
        ):
            ProductIngredient.objects.create(
                product=product,
                ingredient=ingredient,
                strength_value=Decimal(value),
                strength_unit=self.units[unit],
                per_value=Decimal(per_value),
                per_unit=self.units[per_unit] if per_unit else None,
            )
        if not (
            old.products.exists()
            or DoseRegimen.objects.filter(generic=old).exists()
            or ClinicalNote.objects.filter(generic=old).exists()
            or old.review_status in SIGNED_OFF_STATUSES
        ):
            old.review_status = ReviewStatus.ARCHIVED
            old.save()
        AuditLog.objects.create(
            actor=import_user(),
            action="composition_corrected",
            object_type=product._meta.label,
            object_id=str(product.pk),
            before=before,
            after={"generic": generic.name, "ingredients": [" ".join(map(str, w)) for w in wanted]},
            reason="Ingredient names re-read from the register's own composition text",
        )
