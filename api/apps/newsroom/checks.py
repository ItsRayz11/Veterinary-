"""Deterministic checks on what the AI returns. None of them ask a model, and all must pass."""

import re
from datetime import date
from difflib import SequenceMatcher

from apps.ai.triage import CLINICAL
from apps.core.text import normalize_name

MIN_WORDS, MAX_WORDS = 90, 700
COPY_RUN = 14  # this many words in a row from the source counts as copying
# Subjects that wait for a vet even when both AI roles call them harmless.
SAFETY = re.compile(
    r"\d\s*(mg|mcg|µg|ml|iu)\b|\b(mg|mcg|µg|ml|iu)/|"
    r"\b(recall(s|ed)?\b|outbreak|epidemic|vaccin\w*|immuni[sz]\w*|withdrawal period|residue|"
    r"antimicrobial|zoono\w*|diseases?\b|infect\w*|influenza|bird flu|foot.and.mouth|fmd\b|ppr\b|"
    r"lumpy skin|brucell\w*|rabies|rabid|anthrax|mastitis|tubercul\w*|newcastle|parasit\w*|"
    r"deworm\w*|cull(s|ed|ing)?\b|quarantine|medicat\w*|medicines?\b|drugs?\b|symptoms?\b)",
    re.I,
)
STOCK_PHRASES = re.compile(
    r"\b(delve|tapestry|testament to|game.?chang\w+|in today's|ever-evolving|landscape of|"
    r"underscor\w+|pivotal|seamless\w*|foster\w*|it is important to note|in conclusion|"
    r"plays? a (?:vital|crucial|key) role|not only .{3,60} but also|look no further|"
    r"cutting-edge|a beacon of|unlock\w*)\b|—",
    re.I,
)


def plain(s: str) -> str:
    s = (s or "").lower().replace("’", "'").replace("‘", "'")
    s = s.replace("“", '"').replace("”", '"').replace("–", "-").replace("—", "-")
    return re.sub(r"\s+", " ", s).strip()


def words(s: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", plain(s))


def numbers(s: str) -> set[str]:
    """Digit groups without thousands separators or leading zeros: '1,500' and '1500' match."""
    s = re.sub(r"(?<=\d),(?=\d{2,3}\b)", "", s or "")
    return {n.lstrip("0") or "0" for n in re.findall(r"\d+", s)}


def strange_numbers(text: str, evidence: str) -> list[str]:
    return sorted(numbers(text) - numbers(evidence))


def copied_run(text: str, evidence: str) -> str:
    """The first long run of words lifted straight from the source, or ''."""
    src, own = " ".join(words(evidence)), words(text)
    for i in range(len(own) - COPY_RUN + 1):
        run = " ".join(own[i : i + COPY_RUN])
        if f" {run} " in f" {src} ":
            return run
    return ""


def is_clinical(text: str) -> bool:
    return bool(CLINICAL.search(text) or SAFETY.search(text))


MARKS = set(
    "assistant associate junior senior deputy chief additional professor lecturer officer "
    "assistantship bs bsc dvm ms msc mphil phd postdoc diploma masters undergraduate postgraduate "
    "spring summer autumn fall winter male female first second third".split()
)


def marks(s: str) -> set[str]:
    """Words that tell two otherwise equal titles apart."""
    return MARKS & set(words(s))


def similar(a: str, b: str) -> bool:
    a, b = normalize_name(a), normalize_name(b)
    if not a or not b:
        return False
    # A grade, edition or year that differs, or another rank, degree or season, is another notice.
    if numbers(a) != numbers(b) or marks(a) != marks(b):
        return False
    return SequenceMatcher(None, a, b).ratio() >= 0.85


STOP = set(
    "the a an of for in on at to and or with by from is are be new university pakistan 2025 2026 "
    "2027 2028 announcement notice department faculty".split()
)


def same_story(a: str, b: str) -> bool:
    """Two headlines about the same thing: near-identical, or most of their telling words shared."""
    if similar(a, b):
        return True
    if marks(a) and marks(b) and marks(a) != marks(b):
        return False
    x, y = ({w for w in words(t) if w not in STOP and len(w) > 2} for t in (a, b))
    if min(len(x), len(y)) < 4:
        return False
    return len(x & y) / len(x | y) >= 0.5


def draft_problems(draft, evidence: str) -> list[str]:
    """Why this draft may not be published. Empty = passed."""
    out = []
    whole = f"{draft.title}\n{draft.excerpt}\n{draft.body}"
    n = len(words(draft.body))
    if n < MIN_WORDS:
        out.append(f"The article has only {n} words.")
    if n > MAX_WORDS:
        out.append(f"The article has {n} words; the limit is {MAX_WORDS}.")
    if not draft.title.strip() or len(draft.title) > 120:
        out.append("The title is missing or too long.")
    if odd := strange_numbers(whole, evidence):
        out.append(f"These numbers are not on the source pages: {', '.join(odd[:8])}.")
    if len(draft.claims) < 3:
        out.append("Fewer than three statements are backed by a quote.")
    src = plain(evidence)
    missing = [c.quote for c in draft.claims if len(c.quote) < 8 or plain(c.quote) not in src]
    if missing:
        out.append(
            f"{len(missing)} quote(s) are not on the source pages, e.g. '{missing[0][:120]}'"
        )
    if run := copied_run(draft.body, evidence):
        out.append(f"Copied from the source: '{run}'")
    if m := STOCK_PHRASES.search(whole):
        out.append(f"Stock phrase: '{m[0]}'")
    # Any "<" counts: saving strips markup from it onwards and would cut the text off.
    if re.search(r"https?://|www\.|\]\(", draft.body, re.I) or "<" in whole:
        out.append("The text contains a link or markup.")
    return out


MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()


def deadline(value: str | None, quote: str, evidence: str) -> date | None:
    """The deadline, only if its quote is on the page and contains that same day, month and year."""
    if not value or not quote or plain(quote) not in plain(evidence):
        return None
    try:
        d = date.fromisoformat(value)
    except ValueError:
        return None
    seen = numbers(quote)
    named = MONTHS[d.month - 1] in plain(quote)
    # 03/04/2027 is 3 April or 4 March: unknown, so no date is shown. 2027-04-03 is clear.
    if not named and d.day <= 12 and d.day != d.month and value not in quote:
        return None
    month_ok = named or str(d.month) in seen
    year_ok = str(d.year) in seen or str(d.year % 100) in seen
    return d if str(d.day) in seen and month_ok and year_ok else None


def on_page(value: str, evidence: str) -> bool:
    """Case, accents and punctuation do not matter. Scripts other than Latin are compared as is."""
    name = normalize_name(value)
    if re.search(r"[^\W\d_a-zA-Z\u00c0-\u024f]", value):
        return plain(value) in plain(evidence)
    return bool(name) and f" {name} " in f" {normalize_name(evidence)} "
