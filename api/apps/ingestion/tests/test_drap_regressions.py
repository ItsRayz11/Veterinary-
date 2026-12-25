"""Regressions found while loading the real DRAP files."""

import pytest
from django.core.exceptions import ValidationError
from django.core.management import call_command

from apps.ingestion import services
from apps.ingestion.adapters import drap
from apps.ingestion.tests.test_drap_adapters import APPLICATIONS, env, load  # noqa: F401
from apps.pharma.models import Generic, Product


def test_a_composition_column_can_never_overwrite_the_generic_name():
    """An old alias mapped 'composition' onto 'generic_name', so the composition text silently
    replaced the generic's name."""
    text = (
        "brand_name,generic_name,manufacturer,composition\n"
        "Zed,Enrofloxacin,Acme,Each ml contains: Enrofloxacin 100 mg\n"
    )
    row = services.parse_csv(text)[0]
    assert row["generic_name"] == "Enrofloxacin"
    assert row["composition"].startswith("Each ml")


def test_two_columns_meaning_the_same_field_are_refused():
    with pytest.raises(ValidationError, match="both mean"):
        services.parse_csv("brand,product_name,generic_name,manufacturer\nA,B,C,D\n")


def test_generic_names_come_from_ingredients_not_from_composition_text(env):  # noqa: F811
    load(env, drap.clean_vet_applications(APPLICATIONS))
    names = set(Generic.objects.values_list("name", flat=True))
    assert "Ivermectin" in names and "Doramectin" in names
    assert not any("Each" in n or "Contains" in n for n in names)


def _read(text):
    comp = drap.parse_composition(text)
    return [(i["name"], i["value"], i["unit"]) for i in comp["ingredients"]], comp["unparsed"]


@pytest.mark.parametrize(
    ("text", "ingredients", "unparsed"),
    [
        ("Amoxycillin\n(as Trihydrate)…150mg", [("Amoxycillin As Trihydrate", "150", "mg")], []),
        ("Tylosin Tartrate eq.\nto Tylosin base…200mg", [("Tylosin", "200", "mg")], []),
        (
            "Oxytetracycllin HCl\neq. to Ocytetracycllin …200mg",
            [("Oxytetracycline", "200", "mg")],
            [],
        ),
        (
            "Oxytetracycline HCl eq. to\nOxytetracycline…50mg",
            [("Oxytetracycline", "50", "mg")],
            [],
        ),
        ("Neomycin Sulphate 720mg Eq. to Neomycin Base…500mg", [("Neomycin", "500", "mg")], []),
        # the amount inside the phrase belongs to the second name, so the last one is the first's
        (
            "Amoxicillin Trihydrate Eq. to 871.2mg Amoxicillin…1000mg",
            [("Amoxicillin Trihydrate", "1000", "mg")],
            [],
        ),
        # which of the two the strength belongs to is not certain: no strength is recorded
        ("Oxytetracycline Eq. to Oxytetracycline Dihydrate…300mg", [], ["Oxytetracycline"]),
    ],
)
def test_one_ingredient_stated_two_ways_stays_one(text, ingredients, unparsed):
    assert _read(f"Each ml Contains:\n{text}") == (ingredients, unparsed)


def test_a_misspelt_header_is_still_a_header():
    comp = drap.parse_composition("Eaxh 1000gm Powder Contains:\nTylosin Tartrate…100gm")
    assert (comp["per_value"], comp["per_unit"], comp["unparsed"]) == ("1000", "g", [])


def test_stored_products_are_corrected_from_their_own_text(env, capsys):  # noqa: F811
    load(env, drap.clean_vet_applications(APPLICATIONS))
    good = Product.objects.get(brand_name="Doramall 1% Injection")
    bad = Product.objects.get(brand_name="Ivermall 3.15% Injection")
    old = Generic.objects.create(name="(as Trihydrate) + Amoxycillin")
    bad.description = bad.description.replace(
        "Ivermectin…31.5mg", "Amoxycillin | (as Trihydrate)…150mg"
    )
    bad.generic = old
    bad.save()
    call_command("fix_drap_compositions")
    bad.refresh_from_db()
    assert bad.generic == old and "1 product(s) would be corrected" in capsys.readouterr().out
    call_command("fix_drap_compositions", "--apply")
    bad.refresh_from_db()
    old.refresh_from_db()
    assert bad.generic.name == "Amoxycillin As Trihydrate" and old.review_status == "archived"
    assert [str(i.ingredient) for i in bad.ingredients.all()] == ["Amoxycillin As Trihydrate"]
    assert bad.slug == "ivermall-315-injection" and good.generic.name == "Doramectin"
    capsys.readouterr()
    call_command("fix_drap_compositions", "--apply")
    assert "0 product(s) corrected" in capsys.readouterr().out
