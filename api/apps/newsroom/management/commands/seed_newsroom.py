import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q

from apps.automation import safe_http
from apps.countries.models import Country
from apps.newsroom import watch
from apps.newsroom.models import NewsSource

DATA = Path(__file__).resolve().parents[2] / "data"
FIELDS = ("name", "organization", "type", "link_pattern", "vet_only")


class Command(BaseCommand):
    help = (
        "Register the websites in newsroom/data/<list>.json (file name = ISO country code, or INT "
        "for international). Existing addresses are left as staff set them."
    )

    def add_arguments(self, parser):
        parser.add_argument("list", choices=sorted(p.stem for p in DATA.glob("*.json")))
        parser.add_argument(
            "--check", action="store_true", help="Only test the pages; save nothing"
        )

    def handle(self, *args, **opts):
        rows = json.loads((DATA / f"{opts['list']}.json").read_text(encoding="utf-8"))
        country = None
        if opts["list"] != "INT" and not opts["check"]:
            country = Country.objects.filter(iso2=opts["list"]).first()
            if country is None:
                raise CommandError(f"Country {opts['list']} is not in the database.")
        made = [
            NewsSource(
                url=r["url"], seed_url=r["url"], country=country,
                **{k: r[k] for k in FIELDS if k in r},
            )
            for r in rows
        ]  # fmt: skip
        if opts["check"]:
            with ThreadPoolExecutor(5) as pool:
                for line in pool.map(self._check, made):
                    self.stdout.write(line)
            return
        new = 0
        for s in made:
            if not NewsSource.objects.filter(Q(url=s.url) | Q(seed_url=s.url)).exists():
                s.full_clean()
                s.save()
                new += 1
        self.stdout.write(f"{new} website(s) added, {len(made) - new} already registered")

    @staticmethod
    def _check(s: NewsSource) -> str:
        try:
            found = watch.candidates(s, watch._get(s.url, {}, safe_http.fetch))
        except safe_http.FetchError as exc:
            return f"FAIL {s.name} | {s.url} | {exc}"
        sample = " || ".join(f"{t[:60]} <{u[-60:]}>" for u, t, _ in found[:3])
        return f"{'ok  ' if found else 'NONE'} {len(found):3} {s.name} | {sample}"
