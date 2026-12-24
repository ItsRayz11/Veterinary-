"""HTML to plain text and links, standard library only. Nothing here runs or trusts page code."""

import re
from html.parser import HTMLParser
from urllib.parse import quote, urldefrag, urljoin

ALWAYS_SKIP = {"script", "style", "noscript", "svg", "template", "iframe"}
CHROME = {"nav", "footer", "aside", "form"}
BLOCK = {
    "p", "div", "br", "li", "tr", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "section",
    "article", "table", "ul", "ol", "header", "main", "dt", "dd", "blockquote",
}  # fmt: skip
MAX_TEXT = 12_000
_SESSION = re.compile(r"/\(S\([a-z0-9]+\)\)", re.I)  # ASP.NET puts a visitor id in the address


class _Reader(HTMLParser):
    def __init__(self, base: str, skip: set[str]):
        super().__init__(convert_charrefs=True)
        self.base, self.skip = base, skip
        self.depth = 0
        self.out: list[str] = []
        self.links: list[tuple[str, str]] = []
        self.heading, self.page_title, self.og_title = "", "", ""
        self._href, self._anchor, self._in = "", [], ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in self.skip:
            self.depth += 1
        if tag == "meta" and a.get("property") == "og:title":
            self.og_title = a.get("content") or ""
        if tag in ("title", "h1"):
            self._in = tag
        if tag in BLOCK:
            self.out.append("\n")
        if tag == "a" and not self.depth and a.get("href"):
            self._href, self._anchor = a["href"], []

    def handle_endtag(self, tag):
        if tag in self.skip and self.depth:
            self.depth -= 1
        if tag == self._in:
            self._in = ""
        if tag == "a" and self._href:
            self.links.append((clean_url(self.base, self._href), squash(" ".join(self._anchor))))
            self._href = ""
        if tag in BLOCK:
            self.out.append("\n")

    def handle_data(self, data):
        if self._in == "title":
            self.page_title += data
            return
        if self._in == "h1" and len(self.heading) < 300:
            self.heading += data
        if self.depth:
            return
        if self._href:
            self._anchor.append(data)
        self.out.append(data)


def safe(s: str) -> str:
    """No NUL (PostgreSQL refuses it) and no real < or >, so page text can never act as markup."""
    return (s or "").replace("\x00", "").replace("<", "‹").replace(">", "›")


def squash(s: str) -> str:
    return re.sub(r"\s+", " ", safe(s)).strip()


_CHARSET = re.compile(rb"""<meta[^>]{0,200}charset\s*=\s*["']?([\w-]{3,20})""", re.I)


def decode(body: bytes) -> str:
    """UTF-8 when it is valid, else what the page declares, else the old Windows default."""
    try:
        return body.decode("utf-8")
    except UnicodeDecodeError:
        pass
    m = _CHARSET.search(body[:4096])
    try:
        return body.decode(m[1].decode() if m else "windows-1252", errors="replace")
    except LookupError:
        return body.decode("utf-8", errors="replace")


def is_binary(body: bytes) -> bool:
    return body.lstrip()[:4] in (b"%PDF", b"PK\x03\x04", b"\x89PNG") or b"\x00" in body[:2048]


def clean_url(base: str, href: str) -> str:
    """Absolute address without fragment or session id, with spaces and the like escaped."""
    try:
        url = urldefrag(urljoin(base, href.strip()))[0]
    except ValueError:
        return ""
    return quote(_SESSION.sub("", url), safe="%/:=&?~+!$,;'@()*[]")


def _read(html: str, base: str, skip: set[str]) -> _Reader:
    r = _Reader(base, skip)
    r.feed(html)
    r.close()
    return r


def page(html: str, base: str) -> tuple[str, str]:
    """(title, readable text). Menus and footers are dropped unless that leaves nothing (some
    sites never close their <nav>, which would otherwise swallow the page)."""
    r = _read(html, base, ALWAYS_SKIP | CHROME)
    text = _lines(r.out)
    if len(text) < 200:
        r2 = _read(html, base, ALWAYS_SKIP)
        text = max(text, _lines(r2.out), key=len)
    title = squash(r.og_title) or squash(r.heading) or squash(r.page_title)
    return title[:300], text[:MAX_TEXT]


def _lines(parts: list[str]) -> str:
    seen, out = set(), []
    for line in "".join(parts).split("\n"):
        line = squash(line)
        if line and line not in seen:  # repeated menu and card text adds nothing
            seen.add(line)
            out.append(line)
    return "\n".join(out)


def links(html: str, base: str, pattern: str = "") -> list[tuple[str, str]]:
    """Links in page order as (address, longest link text), one row per address."""
    found = _read(html, base, ALWAYS_SKIP | (set() if pattern else CHROME)).links
    rx = re.compile(pattern, re.I) if pattern else None
    best: dict[str, str] = {}
    for url, text in found:
        if not url.lower().startswith(("http://", "https://")) or len(url) > 1000 or url == base:
            continue
        if rx and not rx.search(url):
            continue
        if not rx and len(text) < 20:  # without a pattern, only headline-like links count
            continue
        if len(text) > len(best.get(url, "")) or url not in best:
            best[url] = text
    return [(u, _generic(t)) for u, t in best.items()]


def _generic(text: str) -> str:
    """'Read more' is not a title; the page's own heading is used instead."""
    t = re.sub(r"[^a-z ]", "", text.lower()).strip()
    vague = {"", "read more", "learn more", "view", "view all", "download", "apply now", "details",
             "click here", "more", "view details", "see all"}  # fmt: skip
    return "" if t in vague else text[:300]
