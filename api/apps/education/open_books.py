"""Veterinary textbooks anyone can read online for free.

Links only: the text stays on the publisher's site. Authors and licences are stated only where a
library catalogue or the book's own page gives them (checked December 2026). A book whose catalogue
records disagree about its licence is left out rather than guessed.
"""

from apps.education.models import BookReference

# (title, authors, url, note)
OPEN_BOOKS = [
    (
        "Veterinary Histology",
        "Ryan Jennings, Christopher Premanandan",
        "https://ohiostate.pressbooks.pub/vethisto/",
        "Free online textbook, The Ohio State University. Licence: CC BY-NC 4.0.",
    ),
    (
        "CVM Large Animal Anatomy",
        "Roxanne Larsen",
        "https://open.lib.umn.edu/largeanimalanatomy/",
        "Free online textbook, University of Minnesota. Licence: CC BY-NC 4.0.",
    ),
    (
        "Large Animal Surgery: Supplemental Notes",
        "Erin Malone",
        "https://open.lib.umn.edu/largeanimalsurgery/",
        "Free online textbook, University of Minnesota. Licence: CC BY-NC.",
    ),
    (
        "Vet Med: Applied GI Physiology, Supplemental Notes",
        "Erin Malone",
        "https://open.lib.umn.edu/vetphysioapplied/",
        "Free online textbook, University of Minnesota. Licence: CC BY-NC 4.0.",
    ),
    (
        "The organ-ised life of animals",
        "",
        "https://opentext.csu.edu.au/organisedlifeofanimals/",
        "Free first-year anatomy and physiology textbook, Charles Sturt University. "
        "Licence: CC BY-SA 4.0.",
    ),
    (
        "eClinPath",
        "",
        "https://eclinpath.com/",
        "Online textbook of veterinary clinical pathology. Free to read; copyright of the authors.",
    ),
    (
        "Merck Veterinary Manual",
        "",
        "https://www.merckvetmanual.com/",
        "Free to read online; all rights reserved by the publisher.",
    ),
    (
        "WOAH Codes and Manuals",
        "World Organisation for Animal Health",
        "https://www.woah.org/en/what-we-do/standards/codes-and-manuals/",
        "International standards for terrestrial and aquatic animal health. Free to read online.",
    ),
]


def load_open_books() -> int:
    """Add the books that are missing; returns how many were added.

    Runs on every deploy, so a row staff have edited or unpublished is never touched again.
    """
    added = 0
    for title, authors, url, note in OPEN_BOOKS:
        if BookReference.objects.filter(url=url).exists():
            continue
        BookReference.objects.create(
            title=title, authors=authors, url=url, note=note, is_published=True
        )
        added += 1
    return added
