"""One openly licensed illustration per article, from Wikimedia Commons, with its credit."""

import html
import json
import re
import time
from urllib.parse import urlencode

from apps.automation import safe_http
from apps.core.licensing import is_open_license

API = "https://commons.wikimedia.org/w/api.php?"
MIN_WIDTH = 1000
# Archive and military photos match animal words often but do not suit a news story.
UNSUITABLE = re.compile(r"\b(navy|army|soldiers?|military|marines?|war|1[89]\d\d)\b")


def _text(meta: dict, key: str) -> str:
    raw = (meta.get(key) or {}).get("value") or ""
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", str(raw)))).strip()


def find(query: str, used: set[str] = frozenset(), fetch=safe_http.fetch) -> dict | None:
    """The best-ranked usable photo as Article image fields, or None. Raises FetchError when the
    search itself fails, so an outage is not mistaken for "no photo exists"."""
    wanted = [w for w in re.findall(r"[a-z]{3,}", query.lower())]
    if not wanted:
        return None
    url = API + urlencode(
        {
            "action": "query", "format": "json", "generator": "search", "gsrnamespace": 6,
            "gsrsearch": f"filetype:bitmap {' '.join(wanted[:4])}", "gsrlimit": 20,
            "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata", "iiurlwidth": 1280,
        }
    )  # fmt: skip
    try:
        status, body, _ = fetch(url, deadline=time.monotonic() + 15)
        if status != 200:
            raise safe_http.FetchError(f"HTTP {status}")
        found = json.loads(body).get("query", {}).get("pages", {}).values()
    except (ValueError, AttributeError) as exc:
        raise safe_http.FetchError("The answer could not be read.") from exc
    for p in sorted(found, key=lambda p: p.get("index", 99)):
        info = (p.get("imageinfo") or [{}])[0]
        meta = info.get("extmetadata") or {}
        name = re.sub(r"^File:|\.\w+$", "", p.get("title", "")).replace("_", " ")
        about = f"{name} {_text(meta, 'ImageDescription')}".lower()
        w, h = info.get("width") or 0, info.get("height") or 1
        licence, credit = _text(meta, "LicenseShortName"), _text(meta, "Artist")
        if (
            info.get("mime") != "image/jpeg" or w < MIN_WIDTH or not 1.2 <= w / h <= 2.2
            or not is_open_license(licence) or not credit
            or UNSUITABLE.search(about)
            or not all(x.rstrip("s") in about for x in wanted[:4])
        ):  # fmt: skip
            continue
        src = (info.get("thumburl") or "").split("?")[0]
        if not src.startswith("https://") or src in used or len(src) > 1000:
            continue
        return {
            "image_url": src,
            "image_alt": name[:200],
            "image_page_url": info.get("descriptionurl", "")[:1000],
            "image_credit": credit[:300],
            "image_license": licence[:80],
            "image_license_url": _text(meta, "LicenseUrl")[:300],
        }
    return None
