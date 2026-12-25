"""Veterinary books anyone can read or download for free.

Links only: the files stay on the publisher's site, because most of these licences do not allow a
copy here. Each link was opened from the owner's own connection (December 2026).
"""

from apps.education.models import BookReference

# (title, authors, url, note)
OPEN_BOOKS = [
    (
        "A manual for the primary animal health care worker",
        "FAO",
        "https://www.fao.org/4/t0690e/t0690e00.htm",
        "Full book online. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "Animal Reproduction in Veterinary Medicine",
        "Faruk Aral, Rita Payan-Carreira, Miguel Quaresma (editors)",
        "https://www.intechopen.com/books/8545",
        "Free PDF chapters, IntechOpen. Open access.",
    ),
    (
        "Laboratory manual: small-scale production and testing of I-2 Newcastle vaccine",
        "FAO",
        "https://www.fao.org/4/ac802e/ac802e.pdf",
        "PDF download. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "A Bird's-Eye View of Veterinary Medicine",
        "Carlos C. Perez-Marin (editor)",
        "https://www.intechopen.com/books/1667",
        "Free PDF chapters, IntechOpen. Open access.",
    ),
    (
        "African animal trypanosomosis: field guide to diagnosis, treatment and prevention",
        "FAO",
        "https://www.fao.org/4/x0413e/x0413e.pdf",
        "PDF download. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "Distribution and impact of helminth diseases of livestock in developing countries",
        "FAO",
        "https://www.fao.org/4/t0584e/t0584e00.htm",
        "Full book online. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "eClinPath",
        "Cornell University College of Veterinary Medicine",
        "https://eclinpath.com/",
        "Online textbook of veterinary clinical pathology. Free to read.",
    ),
    (
        "Good practices for the meat industry",
        "FAO",
        "https://www.fao.org/4/y5454e/y5454e.pdf",
        "PDF download. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "Manual on livestock disease surveillance and information systems",
        "FAO",
        "https://www.fao.org/4/x3331e/x3331e00.htm",
        "Full book online. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "Manual on meat inspection for developing countries",
        "FAO",
        "https://www.fao.org/4/t0756e/t0756e00.htm",
        "Full book online. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "Paraveterinary Medicine: an information kit on low-cost health care practices",
        "",
        "https://zenodo.org/records/7845349/files/Paraveterinary%20Medicine_An%20Information%20Kit%20on%20Low-Cost%20Health%20Care%20Practices%20%5Bscanned%5D.pdf?download=1",
        "PDF download (80 MB). Licence: CC BY 4.0.",
    ),
    (
        "Small-scale dairy farming manual, volume 1",
        "FAO",
        "https://www.fao.org/4/t1265e/t1265e.pdf",
        "PDF download. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "Ticks and tick-borne diseases",
        "FAO",
        "https://www.fao.org/4/x6538e/x6538e00.htm",
        "Full book online. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "Updates on Veterinary Anatomy and Physiology",
        "Catrin Sian Rutland, Samir A.A. El-Gendy (editors)",
        "https://www.intechopen.com/books/10665",
        "Free PDF chapters, IntechOpen. Open access.",
    ),
    (
        "Veterinary Anatomy and Physiology",
        "Catrin Sian Rutland, Valentina Kubale (editors)",
        "https://www.intechopen.com/books/7144",
        "Free PDF chapters, IntechOpen. Open access.",
    ),
    (
        "Veterinary Medicine and Pharmaceuticals",
        "Samuel Oppong Bekoe, Mani Saravanan, Reimmel Kwame Adosraku, P K Ramkumar (editors)",
        "https://www.intechopen.com/books/8634",
        "Free PDF chapters, IntechOpen. Open access.",
    ),
    (
        "Veterinary public health and control of zoonoses in developing countries",
        "FAO",
        "https://www.fao.org/4/y4962t/y4962t.pdf",
        "PDF download. Free, Food and Agriculture Organization of the United Nations.",
    ),
    (
        "WOAH Codes and Manuals",
        "World Organisation for Animal Health",
        "https://www.woah.org/en/what-we-do/standards/codes-and-manuals/",
        "International standards for terrestrial and aquatic animal health. Free to read online.",
    ),
]

# Sites that refused readers in Pakistan with an error page (checked in a browser, December 2026).
# Their rows are unpublished on deploy; staff can publish one again under a different address.
BLOCKED_URLS = [
    "https://ohiostate.pressbooks.pub/vethisto/",
    "https://open.lib.umn.edu/largeanimalanatomy/",
    "https://open.lib.umn.edu/largeanimalsurgery/",
    "https://open.lib.umn.edu/vetphysioapplied/",
    "https://opentext.csu.edu.au/organisedlifeofanimals/",
    "https://www.merckvetmanual.com/",
]


def load_open_books() -> int:
    """Add the books that are missing and retire the blocked ones; returns how many were added.

    Runs on every deploy, so a listed row staff have edited or unpublished is never touched again.
    """
    BookReference.objects.filter(url__in=BLOCKED_URLS).update(is_published=False)
    added = 0
    for title, authors, url, note in OPEN_BOOKS:
        if BookReference.objects.filter(url=url).exists():
            continue
        BookReference.objects.create(
            title=title, authors=authors, url=url, note=note, is_published=True
        )
        added += 1
    return added
