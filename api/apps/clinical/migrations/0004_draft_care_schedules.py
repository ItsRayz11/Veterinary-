"""Draft vaccination and deworming schedules, each copied from a published document.

They are `source_found_pending_review`: nobody can start one until a veterinarian approves it in the
review queue. Where the source leaves something open (a starting age, the end of a course) the draft
says so in its notes instead of filling it in.
"""

from django.db import migrations
from django.utils import timezone

WSAVA = {
    "url": "https://wsava.org/wp-content/uploads/2024/05/"
    "2024-Guidelines-for-the-Vaccination-of-Dogs-and-Cats.pdf",
    "title": "2024 Guidelines for the Vaccination of Dogs and Cats (summary by the WSAVA)",
    "publisher": "World Small Animal Veterinary Association",
}
ESCCAP = {
    "url": "https://www.esccap.org/uploads/docs/ag51r456_0778_ESCCAP_GL1__English_2026_v23.pdf",
    "title": "ESCCAP Guideline 01: Worm Control in Dogs and Cats",
    "publisher": "European Scientific Counsel Companion Animal Parasites",
}
ACIAR = {
    "url": "https://research.aciar.gov.au/aik-saath/sites/_co-lab.aciar.gov.au.aik-saath/files/"
    "2022-08/Vaccination%20Factsheet%20in%20English.pdf",
    "title": "Vaccination Factsheet, small ruminants in Sindh and Punjab",
    "publisher": "Australian Centre for International Agricultural Research",
}
CORE_NOTE = (
    "The source gives earlier doses every 2 to 4 weeks before the 16-week dose but, in this "
    "summary, no age to start: add those lines before approving. Rabies is core where rabies is "
    "endemic; its timing follows the vaccine label and local law."
)
HERD_NOTE = (
    "The factsheet is a general set of guidelines: follow the product's own instructions and local "
    "advice. It also advises PPR vaccination in about February{ccpp}; those follow the calendar, "
    "not the last dose, so they are not steps here."
)


def core(vaccine):
    return (
        f"16 weeks | {vaccine}: last dose of the first course | At 16 weeks of age or older\n"
        f"26 weeks | {vaccine}: revaccination | At or after 26 weeks of age"
    )


def half_yearly(*vaccines):
    return "\n".join(f"6 months, then every 6 months | {v} vaccine" for v in vaccines)


# title, kind, species, country, anchor, steps, notes, source, where in the source
DRAFTS = [
    (
        "Puppy core vaccination, end of first course", "vaccination", "dog", None, "birth",
        core("Core vaccine (distemper, adenovirus, parvovirus)"), CORE_NOTE, WSAVA, "p. 2",
    ),
    (
        "Kitten core vaccination, end of first course", "vaccination", "cat", None, "birth",
        core("Core vaccine (parvovirus, calicivirus, herpesvirus)"), CORE_NOTE, WSAVA, "p. 2",
    ),
    (
        "Puppy roundworm treatment", "deworming", "dog", None, "birth",
        "14 days, then every 2 weeks | Roundworm treatment | Stop two weeks after weaning",
        "With a continuing raised risk of infection (such as puppy playgroups) the source advises "
        "monthly treatment up to six months of age. Treat the mother at the first treatment.",
        ESCCAP, "Figure 1",
    ),
    (
        "Kitten roundworm treatment", "deworming", "cat", None, "birth",
        "3 weeks, then every 2 weeks | Roundworm treatment | Stop two weeks after weaning",
        "The source's figure says until weaning and its text says until two weeks after weaning: "
        "please decide. With a continuing raised risk of infection it advises monthly treatment up "
        "to 6 months of age.",
        ESCCAP, "Figure 1 and the Toxocara section",
    ),
    (
        "Sheep: vaccines repeated every 6 months", "vaccination", "sheep", "PK", "last",
        half_yearly("Enterotoxaemia", "Anthrax", "Foot-and-mouth disease"),
        HERD_NOTE.format(ccpp=""), ACIAR, "p. 2",
    ),
    (
        "Goat: vaccines repeated every 6 months", "vaccination", "goat", "PK", "last",
        half_yearly("Enterotoxaemia", "Anthrax", "Foot-and-mouth disease", "Goat pox"),
        HERD_NOTE.format(ccpp=" and CCPP vaccination in November to December"), ACIAR, "p. 2",
    ),
]  # fmt: skip


def draft(apps, schema_editor):
    Schedule = apps.get_model("clinical", "CareSchedule")
    Species = apps.get_model("species", "Species")
    Country = apps.get_model("countries", "Country")
    Source = apps.get_model("sources", "Source")
    SourceLink = apps.get_model("sources", "SourceLink")
    ContentType = apps.get_model("contenttypes", "ContentType")
    ct, _ = ContentType.objects.get_or_create(app_label="clinical", model="careschedule")
    for title, kind, species, iso2, anchor, steps, notes, src, locator in DRAFTS:
        animal = Species.objects.filter(slug=species).first()
        if animal is None or Schedule.objects.filter(title=title).exists():
            continue  # an empty database has no species yet
        country = Country.objects.filter(iso2=iso2).first() if iso2 else None
        source, _ = Source.objects.get_or_create(
            url=src["url"],
            defaults={
                "title": src["title"], "publisher": src["publisher"],
                "source_type": "organization", "canonical_url": src["url"],
                "accessed_date": timezone.localdate(),
            },
        )  # fmt: skip
        obj = Schedule.objects.create(
            title=title, kind=kind, species=animal, country=country, anchor=anchor, steps=steps,
            notes=notes, source_url=src["url"], review_status="source_found_pending_review",
        )  # fmt: skip
        SourceLink.objects.create(
            source=source, content_type=ct, object_id=obj.pk, locator=locator
        )


class Migration(migrations.Migration):
    dependencies = [
        ("clinical", "0003_care_schedules"),
        ("contenttypes", "0002_remove_content_type_name"),
        ("countries", "0002_index_controls"),
        ("sources", "0002_source_identity_and_verification"),
        ("species", "0001_initial"),
    ]
    operations = [migrations.RunPython(draft, migrations.RunPython.noop)]
