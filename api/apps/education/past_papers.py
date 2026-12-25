"""Past examination papers their own examiner publishes for anyone to download.

Links only, straight to the publisher's file. The list is data/past_papers.json: each paper is
[year, exam, paper number, file]. Every link in it was opened in December 2026.
"""

import json
from pathlib import Path

from apps.countries.models import Country
from apps.education.models import PastPaper

DATA = Path(__file__).parent / "data" / "past_papers.json"


def load_past_papers() -> int:
    """Add the papers that are missing; rows staff edited or unpublished are never touched."""
    added = 0
    for examiner in json.loads(DATA.read_text(encoding="utf-8")):
        country = Country.objects.filter(iso2=examiner["country"]).first()
        for year, code, paper, file in examiner["papers"]:
            exam = examiner["exams"][code]
            _, created = PastPaper.objects.get_or_create(
                legal_source_url=examiner["files"].format(file),
                defaults={
                    "university": examiner["publisher"],
                    "degree": examiner["degree"].format(exam),
                    "course": examiner["course"].format(paper),
                    "year": year,
                    "exam_type": exam,
                    "country": country,
                    "license_note": examiner["note"],
                    "is_published": True,
                },
            )
            added += created
    return added
