"""Draft doses from FDA-approved animal drug labels, for a veterinarian to check.

Only the plainest labels are read: an approved (NADA/ANADA) product with one active ingredient, one
animal species named in the dosing section, and exactly one dose rate. A rate per pound must agree
with the rate per kg; when it is the only one it is converted and the draft says so. Anything with
two rates, two species or a loading dose is skipped, never guessed. A daily total that the label
splits into two equal portions is stored as one portion every 12 hours, and the draft says so.
Each draft is `source_found_pending_review`: invisible to the public and to the calculator until a
veterinarian reviewer approves it against the label excerpt stored with it.
"""

import json
import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from decimal import Decimal

from defusedxml import ElementTree
from django.contrib.contenttypes.models import ContentType
from django.db import transaction
from django.utils import timezone

from apps.clinical.models import DoseRegimen, Route
from apps.core.models import ReviewStatus
from apps.countries.models import Country
from apps.pharma.models import Product
from apps.sources.models import Source, SourceLink, SourceType
from apps.species.models import Species
from apps.units.models import Unit

from .adapters import us_dailymed as dm
from .adapters.common import squash

APPROVED = re.compile(r"^(NADA|ANADA)\b", re.I)  # conditional approvals are left out
DOSING_SECTION = "34068-7"
NUMBER = r"(\d+(?:\.\d+)?)"
# "5 mg/kg", "2 to 4 mg per kg", "91 mcg ivermectin per lb"
RATE = re.compile(
    rf"{NUMBER}(?:\s*(?:-|–|to)\s*{NUMBER})?\s*(mg|mcg|µg|μg)\s*(?:[a-z]+\s+){{0,4}}?"
    r"(?:/|per)\s*(kg|kilograms?|lbs?|pounds?)\b",
    re.I,
)
# Any other amount per body weight: a second statement of the dose that must not be ignored.
OTHER_RATE = re.compile(
    r"\d\s*(?:mg|mcg|µg|μg|g|mL|cc|IU|units?)\s*(?:[a-z]+\s+){0,4}?"
    r"(?:/|per)\s*(?:\d+\s*)?(?:lbs?|pounds?|kg|kilograms?)\b",
    re.I,
)
LB_PER_KG = Decimal("2.2046")
ROUNDING = Decimal("0.1")  # labels round one of the two units: "0.1 mg/lb (0.2 mg/kg)"
UNSAFE = re.compile(
    r"loading|minimum|initial dose|first day|followed by|then (?:reduce|decrease)", re.I
)
SPECIES_WORDS = {
    "dog": r"dogs?|canines?|pupp(?:y|ies)",
    "cat": r"cats?|felines?|kittens?",
    "horse": r"horses?|equines?|foals?|mares?|pon(?:y|ies)",
    "cattle": r"cattle|bovines?|calf|calves|cows?|heifers?|steers?",
    "swine": r"swine|pigs?|piglets?|sows?|hogs?",
    "sheep": r"sheep|lambs?|ewes?",
    "goat": r"goats?",
    "poultry": r"poultry|chickens?|broilers?|turkeys?|layers?",
    "other": r"fish|rabbits?|deer|elk|ferrets?|birds?|llamas?|bees?|mink|pheasants?|quail",
}
ROUTES = {
    "ORAL": ("PO", "Oral"),
    "INTRAMUSCULAR": ("IM", "Intramuscular"),
    "INTRAVENOUS": ("IV", "Intravenous"),
    "SUBCUTANEOUS": ("SC", "Subcutaneous"),
}
# "total daily dose of ... divided into 2 equal portions administered approximately 12 hours apart"
SPLIT_DAILY = re.compile(
    r"divided into (?:2|two) equal (?:portions|doses)[^.]{0,60}\b12 hours apart", re.I
)
DAILY_TOTAL = re.compile(r"\btotal daily dose\b", re.I)
ONCE_OR_DIVIDED = re.compile(r"\bsingle daily dose or divided twice daily\b", re.I)
VOLUME_DIVIDED = re.compile(r"\b(?:total dose|total) volume (?:will be |evenly )?divided\b", re.I)
NUMBER_WORDS = {"three": 3, "five": 5, "seven": 7, "ten": 10}
_DAYS = rf"(\d+|{'|'.join(NUMBER_WORDS)})"
EXACT_DAYS = re.compile(rf"\bfor {_DAYS} (?:consecutive days|days in a row)\b", re.I)
MAX_DAYS = re.compile(
    rf"\b(?:for a maximum of|once daily for up to|limit use to) {_DAYS} days\b", re.I
)
MAX_DOSE = re.compile(
    r"\bmaximum dose of (\d+(?:\.\d+)?)\s*mg per (?:horse|dog|cat|animal)\b", re.I
)
# The dose is for part of a species only ("calves (up to 250 lb)"): not usable as a species dose.
ONLY_SOME = re.compile(r"\bcalves\s*\(up to\b", re.I)
INTERVALS = (
    (
        re.compile(
            r"\bonce (?:daily|a day|per day)\b|\bevery 24 hours\b"
            r"|\b(?:the|a) daily dose (?:for|of)\b|\bbody weight daily\b",
            re.I,
        ),
        24,
    ),
    (re.compile(r"\btwice (?:daily|a day)\b|\bevery 12 hours\b", re.I), 12),
    (re.compile(r"\bevery 8 hours\b", re.I), 8),
    (re.compile(r"\bevery 6 hours\b", re.I), 6),
)
UNCLEAR_INTERVAL = re.compile(r"divided|single daily|every other|monthly|once a month", re.I)
EXCERPT = 600
LABEL_URL = "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid="


@dataclass(frozen=True)
class Draft:
    set_id: str
    brand_name: str
    manufacturer: str
    application: str
    species: str
    routes: tuple[tuple[str, str], ...]
    dose_min: Decimal
    dose_max: Decimal
    unit: str
    interval_hours: int | None
    converted_from: str
    excerpt: str
    min_days: int | None = None
    max_days: int | None = None
    max_dose_mg: Decimal | None = None


def _one(pattern: re.Pattern, text: str) -> str | None:
    """The value when the label gives exactly one, else None."""
    found = {m[1].lower() for m in pattern.finditer(text)}
    return found.pop() if len(found) == 1 else None


def _days(pattern: re.Pattern, text: str) -> int | None:
    found = {NUMBER_WORDS.get(m[1].lower()) or int(m[1]) for m in pattern.finditer(text)}
    return found.pop() if len(found) == 1 else None  # "3 days" and "three days" agree


def _interval(text: str) -> int | None:
    if ONCE_OR_DIVIDED.search(text):
        return 24
    text = VOLUME_DIVIDED.sub(" ", text)
    hours = {h for pattern, h in INTERVALS if pattern.search(text)}
    return hours.pop() if len(hours) == 1 and not UNCLEAR_INTERVAL.search(text) else None


def _species(text: str) -> set[str]:
    return {k for k, words in SPECIES_WORDS.items() if re.search(rf"\b(?:{words})\b", text, re.I)}


def _rate(m: re.Match) -> tuple[Decimal, Decimal, str, bool]:
    unit = "mg" if m[3].lower() == "mg" else "mcg"
    return Decimal(m[1]), Decimal(m[2] or m[1]), unit, m[4].lower().startswith("k")


def _one_rate(text: str) -> tuple[Decimal, Decimal, str, str] | None:
    """The single dose per kg (min, max, unit, "converted from" note), or None."""
    rates = {_rate(m) for m in RATE.finditer(text)}
    per_kg = {r[:3] for r in rates if r[3]}
    if not per_kg and len(rates) == 1:
        low, high, unit, _ = rates.pop()
        stated = f"{low} {unit}/lb" if low == high else f"{low} to {high} {unit}/lb"
        kg = [(v * LB_PER_KG).quantize(Decimal("0.0001")) for v in (low, high)]
        return kg[0], kg[1], unit, stated
    if len(per_kg) != 1:
        return None
    low, high, unit = per_kg.pop()
    for lb_low, lb_high, lb_unit, is_kg in rates:
        if is_kg:
            continue
        same = lb_unit == unit and all(
            abs(lb * LB_PER_KG - kg) <= ROUNDING * kg for lb, kg in ((lb_low, low), (lb_high, high))
        )
        if not same:
            return None
    return low, high, unit, ""


def read_label(xml: bytes) -> tuple[Draft | None, str]:
    """(draft, "") or (None, why the label was skipped)."""
    products = dm.parse_label(xml)
    if not products:
        return None, "no product"
    p = products[0]
    same = ("brand_name", "generic_name", "category")
    if any(any(q[k] != p[k] for k in same) for q in products):
        return None, "several different products"  # several strengths of one product are fine
    if not APPROVED.match(p["category"]) or not p["number"]:
        return None, "not an approved product"
    root = ElementTree.fromstring(xml)
    if any(";" in q["composition"] or not q["composition"] for q in products):
        return None, "not one active ingredient with a stated strength"
    routes = {r.get("displayName", "").upper() for r in root.iterfind(".//h:routeCode", dm.NS)}
    if not routes or not routes <= ROUTES.keys():
        return None, "a route the calculator does not handle"
    sections = [
        squash(" ".join(s.itertext()))
        for s in root.iterfind(".//h:section", dm.NS)
        if (c := s.find("h:code", dm.NS)) is not None and c.get("code") == DOSING_SECTION
    ]
    text = " ".join(sections)
    if not text:
        return None, "no dosing section"
    rate = _one_rate(text)
    if rate is None:
        return None, "not exactly one dose rate per kg"
    if OTHER_RATE.search(RATE.sub(" ", text)):
        return None, "a second dose statement"
    if UNSAFE.search(text):
        return None, "dose changes during treatment"
    species = _species(text)
    if len(species) != 1 or "other" in species:
        return None, "not exactly one species"
    dose_min, dose_max, unit, converted_from = rate
    if not 0 < dose_min <= dose_max:
        return None, "unreadable dose"
    if ONLY_SOME.search(text):
        return None, "a dose for only some animals of the species"
    interval = _interval(text)
    if DAILY_TOTAL.search(text):
        if not SPLIT_DAILY.search(text):
            return None, "a daily total without a clear split"
        stated = f"{dose_min}" if dose_min == dose_max else f"{dose_min} to {dose_max}"
        converted_from = f"a total daily dose of {stated} {unit}/kg, given as 2 equal portions"
        dose_min, dose_max, interval = dose_min / 2, dose_max / 2, 12
    exact, longest = _days(EXACT_DAYS, text), _days(MAX_DAYS, text)
    max_dose = _one(MAX_DOSE, text)
    start = max(0, RATE.search(text).start() - EXCERPT // 2)
    return (
        Draft(
            set_id=p["set_id"],
            brand_name=p["brand_name"],
            manufacturer=p["manufacturer"],
            application=f"{p['category']} {p['number']}",
            species=species.pop(),
            routes=tuple(ROUTES[r] for r in sorted(routes)),
            dose_min=dose_min,
            dose_max=dose_max,
            unit="mg/kg" if unit == "mg" else "mcg/kg",
            interval_hours=interval,
            converted_from=converted_from,
            excerpt=text[start : start + EXCERPT],
            min_days=exact,
            max_days=exact or longest,
            max_dose_mg=Decimal(max_dose) if max_dose else None,
        ),
        "",
    )


def collect() -> tuple[list[Draft], dict[str, int]]:
    """Read every animal label. Uses no database connection while it downloads."""
    ids: list[str] = []
    for doctype in dm.DOCTYPES:
        ids += dm._listing(doctype, None)
    drafts, skipped = [], {}

    def read(set_id):
        try:
            return read_label(dm._get(f"{dm.API}/spls/{set_id}.xml"))
        except Exception:  # noqa: BLE001 - one broken label must not stop the run
            return None, "unreadable label"

    with ThreadPoolExecutor(max_workers=6) as pool:
        for draft, why in pool.map(read, dict.fromkeys(ids)):
            if draft:
                drafts.append(draft)
            else:
                skipped[why] = skipped.get(why, 0) + 1
    return drafts, skipped


def _values(draft: Draft) -> dict:
    """The fields of a dose record that come from the label."""
    converted = f" Converted from {draft.converted_from}." if draft.converted_from else ""
    return {
        "dose_min": draft.dose_min,
        "dose_max": draft.dose_max,
        "dose_unit": Unit.objects.get(code=draft.unit),
        "interval_hours": draft.interval_hours,
        "duration_min_days": draft.min_days,
        "duration_max_days": draft.max_days,
        "max_single_dose": draft.max_dose_mg,
        "max_single_dose_unit": Unit.objects.get(code="mg") if draft.max_dose_mg else None,
        "notes": f"US label ({draft.application}) says: “{draft.excerpt}”{converted}",
    }


@transaction.atomic
def _store(draft: Draft) -> str:
    matches = list(
        Product.objects.filter(
            brand_name__iexact=draft.brand_name,
            manufacturer__name__iexact=draft.manufacturer,
            registrations__country__iso2="US",
        )
        .distinct()
        .order_by("pk")
    )
    if not matches or len({m.generic_id for m in matches}) != 1:
        return "no matching product in the catalogue"
    product = matches[0]
    if DoseRegimen.objects.filter(product=product).exists():
        return "already has a dose record"  # never overwrite, whatever its status
    country = Country.objects.get(iso2="US")
    url = f"{LABEL_URL}{draft.set_id}"
    source, _ = Source.objects.get_or_create(
        url=url,
        defaults={
            "source_type": SourceType.PRODUCT_LABEL,
            "title": f"{draft.brand_name} label, {draft.manufacturer} (DailyMed)"[:500],
            "publisher": "US National Library of Medicine, DailyMed",
            "country": country,
            "accessed_date": timezone.localdate(),
        },
    )
    for code, name in draft.routes:
        dose = DoseRegimen(
            generic=product.generic,
            product=product,
            species=Species.objects.get(slug=draft.species),
            route=Route.objects.get_or_create(code=code, defaults={"name": name})[0],
            country=country,
            review_status=ReviewStatus.PENDING_REVIEW,
            **_values(draft),
        )
        dose.full_clean()
        dose.save()
        SourceLink.objects.create(source=source, target=dose, locator="Dosage and administration")
    return "drafted"


def draft_doses(limit: int | None = None) -> dict:
    drafts, skipped = collect()
    stored: dict[str, int] = {}
    for d in drafts[:limit]:
        outcome = _store(d)
        stored[outcome] = stored.get(outcome, 0) + 1
    return {"labels_with_one_clear_dose": len(drafts), "stored": stored, "skipped": skipped}


def refresh_drafts() -> dict:
    """Read the labels of waiting drafts again and correct them. A dose anyone has reviewed is
    never touched; a draft the rules no longer accept is archived with the reason."""
    ct = ContentType.objects.get_for_model(DoseRegimen)
    waiting = DoseRegimen.objects.filter(review_status=ReviewStatus.PENDING_REVIEW)
    by_label: dict[str, list[int]] = {}
    for url, pk in SourceLink.objects.filter(
        content_type=ct, object_id__in=waiting.values("pk"), source__url__startswith=LABEL_URL
    ).values_list("source__url", "object_id"):
        by_label.setdefault(url.removeprefix(LABEL_URL), []).append(pk)

    def read(set_id):
        try:
            return set_id, *read_label(dm._get(f"{dm.API}/spls/{set_id}.xml"))
        except Exception:  # noqa: BLE001 - a label that cannot be read leaves its draft as it is
            return set_id, None, ""

    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(read, by_label))
    report = {"changed": [], "archived": [], "unchanged": 0, "unreadable": 0}
    for set_id, draft, why in results:
        with transaction.atomic():
            doses = waiting.select_for_update(of=("self",)).filter(pk__in=by_label[set_id])
            for dose in doses.select_related("product", "dose_unit"):
                if draft is None and not why:
                    report["unreadable"] += 1
                    continue
                if draft is None:
                    dose.review_status = ReviewStatus.ARCHIVED
                    dose.notes = f"{dose.notes} Draft withdrawn: {why}."
                    dose.save()
                    report["archived"].append(f"{dose.product}: {why}")
                    continue
                new = _values(draft)
                diff = [k for k, v in new.items() if getattr(dose, k) != v]
                if not diff:
                    report["unchanged"] += 1
                    continue
                for k in diff:
                    setattr(dose, k, new[k])
                dose.full_clean()
                dose.save()
                stated = {k: str(new[k]) for k in diff if k != "notes"}
                report["changed"].append(f"{dose.product}: {stated}")
    return report


def as_json(result: dict) -> str:
    return json.dumps(result, indent=2, ensure_ascii=False)
