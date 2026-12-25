"""Read official product labels: pack pictures and the withdrawal wording.

Two publishers: US DailyMed (label XML) and the UK VMD (summary of product characteristics, PDF).
The picture and the link are listing facts and show at once. The withdrawal wording is copied word
for word, never summarised or calculated, and waits in the review queue like every clinical record
(docs/CLINICAL_GOVERNANCE.md). A label that cannot be read safely gives a link and nothing else.
"""

import io
import re
from collections.abc import Iterable, Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from itertools import batched, islice
from urllib.parse import quote, quote_plus

from defusedxml import ElementTree
from django.contrib.contenttypes.models import ContentType
from django.db import close_old_connections, transaction
from django.utils import timezone

from apps.clinical.models import WithdrawalStatement
from apps.core.models import ReviewStatus
from apps.countries.models import Country
from apps.pharma.models import Product, ProductLabel
from apps.sources.models import Source, SourceLink, SourceType

from .adapters import us_dailymed as dm
from .adapters.common import squash

LABEL_PAGE = "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid="
IMAGE = "https://dailymed.nlm.nih.gov/dailymed/image.cfm?setid={set_id}&name={name}"
PACKAGE_SECTION = "51945-4"  # "Package label, principal display panel"
RESIDUE_SECTIONS = {"53412-3", "50743-4"}  # residue warning, food safety warning
MAX_PHOTOS = 4
MAX_TEXT = 1800  # a longer passage is not a withdrawal statement; the label link is shown instead
BATCH = 100

WITHDRAWAL = re.compile(
    r"\bwithdrawal (?:period|time)s?\b|\bmilk discard\b"
    r"|\b(?:be|before|prior to) slaughter(?:ed)?\b"
    r"|\bmust not be used for (?:human )?food\b|\bmilk (?:that has been )?taken\b"
    r"|\bintended for human consumption\b",
    re.I,
)
SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9])")

SPC_LINK = re.compile(r"Summary of product characteristics: (https://\S+)")
SPC_HOST = "https://www.vmd.defra.gov.uk/"
SPC_WITHDRAWAL = re.compile(
    # The older template's heading runs on: "... for the various foodstuffs, including those for
    # which the withdrawal period is zero".
    r"\b(?P<n>\d\.\d{1,2}|\d{1,2}\.)\s*Withdrawal periods?(?:\s*\(s\)|\(s\))?"
    r"(?: for the various foodstuffs,? including those for which the withdrawal period is zero)?"
    r"\s*:?\s*(?P<text>.+?)\s*"
    r"(?=\b[45]\.?\s+[<{\[(]?\s*(?:PHARMACOLOGICAL|IMMUNOLOGICAL)|\b\d\.\d{1,2}\s+[A-Z][a-z])",
    re.S | re.I,
)
PAGE_FURNITURE = re.compile(
    r"\b(?:Revised|Issued|Amended pages|Date of issue):|\bPage \d+ of \d+|\bAN: ?\d", re.I
)


@dataclass(frozen=True)
class Facts:
    url: str
    withdrawal: str = ""
    photos: tuple[str, ...] = ()
    names: tuple[tuple[str, str], ...] = field(default=())  # (brand, manufacturer), US labels only


# ---------- US ----------


def _own_text(section) -> str:
    """A section's words without those of the sections nested in it."""
    text = section.find("h:text", dm.NS)
    title = section.find("h:title", dm.NS)
    parts = [" ".join(e.itertext()) for e in (title, text) if e is not None]
    return squash(" ".join(parts))


def _passage(text: str) -> str:
    """From the first sentence about withdrawal to the last one, everything between included."""
    sentences = SENTENCE.split(text)
    hits = [i for i, s in enumerate(sentences) if WITHDRAWAL.search(s)]
    return " ".join(sentences[hits[0] : hits[-1] + 1]) if hits else ""


def _residue_text(section) -> str:
    """From the first part of a residue section about withdrawal to the last one, with everything
    between them and nested in them: such a section often goes on to user safety."""
    parts = [section, *section.iterfind(".//h:section", dm.NS)]
    texts = [_own_text(p) for p in parts]
    hits = [i for i, t in enumerate(texts) if WITHDRAWAL.search(t)]
    if not hits:
        return ""
    nested = len(parts[hits[-1]].findall(".//h:section", dm.NS))
    return squash(" ".join(texts[hits[0] : hits[-1] + nested + 1]))


def _us_withdrawal(root) -> str:
    coded, found, done = [], [], set()
    for s in root.iterfind(".//h:section", dm.NS):
        code = s.find("h:code", dm.NS)
        if s in done or (code is not None and code.get("code") == PACKAGE_SECTION):
            continue
        if code is not None and code.get("code") in RESIDUE_SECTIONS:
            done.update(s.iterfind(".//h:section", dm.NS))
            coded.append(_residue_text(s))
        else:
            found.append(_passage(_own_text(s)))
    # The label's own residue section is complete; other sections are searched only without one.
    passages = dict.fromkeys(filter(None, coded)) or dict.fromkeys(filter(None, found))
    text = "\n".join(passages)
    return text if len(text) <= MAX_TEXT else ""


def _us_photos(root, set_id: str) -> tuple[str, ...]:
    """Pictures the label itself files under "package label", so never a chemical structure."""
    files = {
        m.get("ID"): m.find("h:value/h:reference", dm.NS).get("value")
        for m in root.iterfind(".//h:observationMedia", dm.NS)
        if m.find("h:value/h:reference", dm.NS) is not None
    }
    names = []
    for s in root.iterfind(".//h:section", dm.NS):
        code = s.find("h:code", dm.NS)
        if code is None or code.get("code") != PACKAGE_SECTION:
            continue
        for ref in s.iterfind(".//h:renderMultiMedia", dm.NS):
            name = files.get(ref.get("referencedObject"), "")
            if name and name.lower().endswith((".jpg", ".jpeg", ".png")) and name not in names:
                names.append(name)
    return tuple(IMAGE.format(set_id=quote(set_id), name=quote_plus(n)) for n in names[:MAX_PHOTOS])


def read_us(xml: bytes) -> Facts | None:
    products = dm.parse_label(xml)
    if not products or not products[0]["set_id"]:
        return None
    root = ElementTree.fromstring(xml)
    set_id = products[0]["set_id"]
    names = tuple(dict.fromkeys((p["brand_name"], p["manufacturer"]) for p in products))
    # A label covering several brands does not say which picture or period belongs to which.
    one = len(names) == 1
    return Facts(
        url=f"{LABEL_PAGE}{set_id}",
        withdrawal=_us_withdrawal(root) if one else "",
        photos=_us_photos(root, set_id) if one else (),
        names=names,
    )


def us_labels() -> Iterator[Facts]:
    ids = dict.fromkeys(i for doctype in dm.DOCTYPES for i in dm._listing(doctype, None))

    def read(set_id):
        try:
            return read_us(dm._get(f"{dm.API}/spls/{set_id}.xml"))
        except Exception:  # noqa: BLE001 - one broken label must not stop the run
            return None

    with ThreadPoolExecutor(max_workers=6) as pool:
        yield from filter(None, pool.map(read, ids))


def _us_products(facts: Facts) -> list[Product]:
    out = []
    for brand, maker in facts.names:
        out += Product.objects.filter(
            brand_name__iexact=brand,
            manufacturer__name__iexact=maker,
            registrations__country__iso2="US",
        ).distinct()
    return out


# ---------- UK ----------


def spc_withdrawal(text: str) -> str:
    """The withdrawal section of a summary of product characteristics, or "" when unclear."""
    found = list(SPC_WITHDRAWAL.finditer(squash(text)))
    if len(found) != 1:
        return ""
    words = squash(PAGE_FURNITURE.split(found[0]["text"])[0])
    return words if 3 <= len(words) <= MAX_TEXT else ""


def read_uk(url: str) -> Facts | None:
    from pypdf import PdfReader  # only this offline job needs it (requirements-jobs.txt)

    try:
        pages = PdfReader(io.BytesIO(dm._get(url))).pages
        text = " ".join(p.extract_text() or "" for p in pages)
    except Exception:  # noqa: BLE001 - a missing or damaged document leaves the record as it is
        return None
    return Facts(url=url, withdrawal=spc_withdrawal(text))


# ---------- storing ----------


@transaction.atomic
def store(product: Product, country: Country, facts: Facts, publisher: str) -> str:
    """Save one label. Returns what happened to its withdrawal wording."""
    ProductLabel.objects.update_or_create(
        product=product,
        country=country,
        defaults={
            "url": facts.url,
            "photos": list(facts.photos),
            "photo_credit": f"{product.manufacturer.name}, via {publisher}"[:200]
            if facts.photos
            else "",
            "checked_at": timezone.now(),
        },
    )
    row = WithdrawalStatement.objects.filter(product=product, country=country).first()
    if row and row.text == facts.withdrawal and row.url == facts.url:
        return "unchanged"
    if not facts.withdrawal:
        if row and row.is_public:  # the label no longer says it: stop showing it, keep the record
            row.review_status = ReviewStatus.NEEDS_VERIFICATION
            row.save()
            return "sent back to review"
        return "no clear statement"
    outcome = "changed, sent to review" if row else "new, sent to review"
    row = row or WithdrawalStatement(product=product, country=country)
    row.text, row.url = facts.withdrawal, facts.url
    row.review_status, row.reviewed_by, row.reviewed_at = ReviewStatus.PENDING_REVIEW, None, None
    row.save()
    source, _ = Source.objects.get_or_create(
        url=facts.url,
        defaults={
            "source_type": SourceType.PRODUCT_LABEL,
            "title": f"{product.brand_name}, official label"[:500],
            "publisher": publisher,
            "country": country,
            "accessed_date": timezone.localdate(),
        },
    )
    SourceLink.objects.get_or_create(
        source=source,
        content_type=ContentType.objects.get_for_model(WithdrawalStatement),
        object_id=row.pk,
        defaults={"locator": "Withdrawal period"},
    )
    return outcome


def _store_all(pairs: Iterable[tuple[Facts, list[int]]], iso2: str, publisher: str) -> dict:
    country = Country.objects.get(iso2=iso2)
    report: dict[str, int] = {}
    for batch in batched(pairs, BATCH):
        close_old_connections()  # reading a batch can outlast an idle database connection
        for facts, pks in batch:
            for product in Product.objects.filter(pk__in=pks).select_related("manufacturer"):
                outcome = store(product, country, facts, publisher)
                report[outcome] = report.get(outcome, 0) + 1
                report["photos"] = report.get("photos", 0) + bool(facts.photos)
    return report


def _merge(found: list[Facts]) -> Facts:
    """One product can have several labels (vial sizes, repackagers). Its withdrawal wording is
    kept only when they all say the same."""
    agreed = len({f.withdrawal for f in found}) == 1
    best = max(found, key=lambda f: bool(f.photos))
    return replace(best, withdrawal=best.withdrawal if agreed else "")


def run_us(limit: int | None = None) -> dict:
    labels = list(islice(us_labels(), limit))
    close_old_connections()  # reading them takes longer than an idle connection lasts
    by_product: dict[int, list[Facts]] = {}
    for facts in labels:
        for product in _us_products(facts):
            by_product.setdefault(product.pk, []).append(facts)
    pairs = ((_merge(found), [pk]) for pk, found in by_product.items())
    return _store_all(pairs, "US", "DailyMed, US National Library of Medicine")


def run_uk(limit: int | None = None) -> dict:
    by_url: dict[str, list[int]] = {}
    rows = Product.objects.filter(
        registrations__country__iso2="GB",
        description__contains="Summary of product characteristics: ",
    ).distinct()
    for pk, text in rows.values_list("pk", "description"):
        m = SPC_LINK.search(text)
        if m and m[1].startswith(SPC_HOST):
            by_url.setdefault(m[1], []).append(pk)
    urls = list(by_url)[:limit]

    def pairs():
        with ThreadPoolExecutor(max_workers=6) as pool:
            for url, facts in zip(urls, pool.map(read_uk, urls), strict=True):
                if facts:
                    yield facts, by_url[url]

    return _store_all(pairs(), "GB", "UK Veterinary Medicines Directorate")
