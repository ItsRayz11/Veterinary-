"""Store stock lists: private to the owner, and what visitors may see of them."""

from datetime import timedelta

import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.countries.models import Country
from apps.marketplace.models import Retailer, StockItem
from apps.pharma.models import Product

MINE = "/api/v1/my/store/"
ITEMS = f"{MINE}items/"
FIND = "/api/v1/stores/availability/"
STORE = {
    "name": "FIXTURE Vet Store", "kind": "offline", "country": "PK", "city": "Lahore",
    "phone": "+92 300 0000000", "share_stock": True,
}  # fmt: skip


@pytest.fixture(autouse=True)
def _seed(db):
    cache.clear()
    call_command("seed_dev_catalog")


def client(name="owner", role=None):
    c = APIClient()
    c.user = User.objects.create_user(name, password="x", **({"role": role} if role else {}))
    c.force_login(c.user)
    return c


def with_store(name="owner", approved=True, **over):
    c = client(name)
    r = c.post(MINE, {**STORE, **over}, format="json")
    assert r.status_code == 201, r.json()
    if approved:
        Retailer.objects.filter(owner=c.user).update(status="approved")
    return c


def add(c, **over):
    body = {"brand": "FIXTURE Brand", "pack": "100 mL", "quantity": 5, "price": "250", **over}
    r = c.post(ITEMS, body, format="json")
    assert r.status_code == 201, r.json()
    return r.json()


def find(q="fixture", **params):
    return APIClient().get(FIND, {"q": q, **params}).json()["results"]


def test_owner_pages_need_an_account_and_a_store():
    for url in (MINE, ITEMS):
        assert APIClient().get(url).status_code in (401, 403)
    c = client()
    assert c.get(MINE).json() == {"store": None}
    assert c.get(ITEMS).status_code == 404


def test_one_store_per_account_and_the_owner_cannot_approve_it():
    c = with_store(approved=False, status="approved")
    assert c.get(MINE).json()["store"]["status"] == "pending"
    assert c.post(MINE, STORE, format="json").status_code == 409
    c.patch(MINE, {"status": "approved"}, format="json")
    assert Retailer.objects.get(owner=c.user).status == "pending"


def test_visitors_see_availability_and_price_but_never_quantities():
    c = with_store()
    item = add(c, low_at=10, expires_on=str(timezone.localdate() + timedelta(days=40)))
    assert item["currency"] == Country.objects.get(iso2="PK").currency_code
    row = find()[0]
    assert (row["brand"], row["price"], row["store"]["city"]) == (
        "FIXTURE Brand",
        "250.00",
        "Lahore",
    )
    assert not {"quantity", "low_at", "expires_on", "shared"} & set(row)
    assert "5" not in {str(v) for v in row.values()}


def test_what_is_not_shared_never_shows():
    c = with_store()
    pk = add(c)["id"]
    assert len(find()) == 1
    for change, undo in (
        ({"shared": False}, {"shared": True}),
        ({"quantity": 0}, {"quantity": 5}),
        ({"expires_on": str(timezone.localdate())}, {"expires_on": None}),
    ):
        c.patch(f"{ITEMS}{pk}/", change, format="json")
        assert find() == [], change
        c.patch(f"{ITEMS}{pk}/", undo, format="json")
        assert len(find()) == 1, undo
    c.patch(MINE, {"share_stock": False}, format="json")
    assert find() == []
    c.patch(MINE, {"share_stock": True}, format="json")
    for state in ("pending", "paused", "removed"):
        Retailer.objects.update(status=state)
        assert find() == []


def test_an_old_count_drops_out_until_the_owner_confirms_it():
    c = with_store()
    add(c)
    StockItem.objects.update(counted_at=timezone.now() - timedelta(days=15))
    assert find() == []
    assert c.post(f"{MINE}confirm/").json()["visible"] == 1
    assert len(find()) == 1


def test_a_new_name_is_approved_again_but_a_pause_is_not_lifted_by_editing():
    c = with_store()
    c.patch(MINE, {"phone": "0300 1111111"}, format="json")
    assert Retailer.objects.get().status == "approved"
    c.patch(MINE, {"name": "Another name"}, format="json")
    assert Retailer.objects.get().status == "pending"
    Retailer.objects.update(status="paused")
    c.patch(MINE, {"name": "Third name"}, format="json")
    assert Retailer.objects.get().status == "paused"
    c.patch(MINE, {"country": "GB"}, format="json")
    assert Retailer.objects.get().country.iso2 == "PK"


def test_stores_cannot_touch_each_other():
    a, b = with_store("a"), with_store("b")
    pk = add(a)["id"]
    assert b.get(ITEMS).json()["results"] == []
    assert b.patch(f"{ITEMS}{pk}/", {"quantity": 1}, format="json").status_code == 404
    assert b.post(f"{ITEMS}{pk}/move/", {"change": -1}, format="json").status_code == 404
    assert b.delete(f"{ITEMS}{pk}/").status_code == 404


def test_sold_and_received_and_running_short():
    c = with_store()
    pk = add(c, low_at=3)["id"]
    move = f"{ITEMS}{pk}/move/"
    assert c.get(MINE).json()["low"] == 0
    assert c.post(move, {"change": -2}, format="json").json()["quantity"] == 3
    assert c.get(MINE).json()["low"] == 1
    assert [i["id"] for i in c.get(f"{ITEMS}?view=low").json()["results"]] == [pk]
    assert c.post(move, {"change": -4}, format="json").status_code == 400
    for bad in (0, "x", None, True, 1.5):
        assert c.post(move, {"change": bad}, format="json").status_code == 400
    assert c.post(move, {"change": 20}, format="json").json()["quantity"] == 23
    c.patch(f"{ITEMS}{pk}/", {"expires_on": str(timezone.localdate())}, format="json")
    assert len(c.get(f"{ITEMS}?view=expiring").json()["results"]) == 1


def test_the_same_medicine_and_pack_is_one_line():
    c = with_store()
    add(c)
    r = c.post(ITEMS, {"brand": "fixture  BRAND", "pack": "100 mL"}, format="json")
    assert r.status_code == 400 and "already" in str(r.json())
    add(c, pack="50 mL")


def test_import_adds_updates_and_refuses_a_bad_paste_whole():
    c = with_store()
    add(c, contains="FIXTURE ingredient")
    url = f"{ITEMS}import/"
    rows = [
        {"brand": "Fixture brand", "pack": "100 mL", "quantity": 9, "price": "300"},
        {"brand": "FIXTURE Two", "quantity": 1},
    ]
    r = c.post(url, {"rows": rows}, format="json").json()
    assert (r["added"], r["updated"], r["items"]) == (1, 1, 2)
    kept = StockItem.objects.get(pack="100 mL")
    assert kept.quantity == 9 and kept.contains == "FIXTURE ingredient"  # column not in the paste
    r = c.post(
        url, {"rows": [{"brand": "Three"}, {"brand": "Four", "quantity": "x"}]}, format="json"
    )
    assert r.status_code == 400 and "Row 2" in str(r.json())
    assert StockItem.objects.count() == 2
    for bad in (None, [], ["text"], [{"brand": "x"}] * 501):
        assert c.post(url, {"rows": bad}, format="json").status_code == 400


def test_a_known_brand_is_matched_and_shows_on_its_product_page():
    p = Product.objects.listed().first() or Product.objects.first()
    Product.objects.filter(pk=p.pk).update(
        review_status="official_regulatory", is_development_data=False
    )
    iso2 = p.manufacturer.country.iso2
    c = with_store(country=iso2)
    assert add(c, brand=p.brand_name.upper())["product"] == p.slug
    offers = APIClient().get(f"/api/v1/products/{p.slug}/offers/").json()
    assert [s["store"]["name"] for s in offers["stores"]] == ["FIXTURE Vet Store"]
    assert [r["brand"] for r in find(p.generic.name)] == [p.brand_name.upper()]
    assert c.get(f"{MINE}suggest/?q={p.brand_name[:4]}").json()["results"]


def test_staff_see_and_approve_a_store():
    add(with_store(approved=False))
    mod = client("mod", Role.MODERATOR)
    row = mod.get("/api/v1/staff/retailers/").json()["results"][0]
    assert (row["owner"], row["items"], row["share_stock"]) == ("owner", 1, True)
    r = mod.patch(f"/api/v1/staff/retailers/{row['id']}/", {"status": "approved"}, format="json")
    assert r.status_code == 200 and r.json()["items"] == 1
    assert len(find()) == 1


def test_staff_match_an_unknown_brand_for_every_store():
    a, b = with_store("a"), with_store("b")
    add(a), add(b, brand="Fixture brand", maker="FIXTURE Maker")
    mod = client("mod", Role.MODERATOR)
    row = mod.get("/api/v1/staff/store-brands/").json()["results"][0]
    assert (row["stores"], row["maker"]) == (2, "FIXTURE Maker")
    p = Product.objects.first()
    Product.objects.filter(pk=p.pk).update(
        review_status="official_regulatory", is_development_data=False
    )
    body = {"brand_key": row["brand_key"], "country": row["country"], "product": p.slug}
    url = "/api/v1/staff/store-brands/match/"
    assert a.post(url, body, format="json").status_code == 403
    assert mod.post(url, body, format="json").json()["matched"] == 2
    assert mod.get("/api/v1/staff/store-brands/").json()["results"] == []


def test_directory_groups_cities_and_filters():
    with_store("a")
    with_store("b", city="lahore", kind="clinic")
    with_store("c", city="Multan", approved=False)
    d = APIClient().get("/api/v1/stores/").json()
    assert d["cities"] == [{"country": "PK", "city": d["cities"][0]["city"], "stores": 2}]
    assert len(APIClient().get("/api/v1/stores/?city=LAHORE").json()["results"]) == 2
    clinics = APIClient().get("/api/v1/stores/?kind=clinic").json()["results"]
    assert [s["kind"] for s in clinics] == ["clinic"]
    assert "owner" not in clinics[0] and "status" not in clinics[0]


@pytest.mark.parametrize(
    "bad",
    [{"phone": "call me"}, {"website": "http://x.example"}, {"city": ""}, {"country": "ZZ"}],
)
def test_store_details_are_checked(bad):
    assert client().post(MINE, {**STORE, **bad}, format="json").status_code == 400


def test_a_store_that_calls_itself_a_clinic_is_checked_again():
    c = with_store()
    assert c.patch(MINE, {"kind": "clinic"}, format="json").json()["store"]["status"] == "pending"
    assert APIClient().get("/api/v1/stores/").json()["results"] == []


def test_the_owner_can_delete_the_store_and_its_list():
    c, other = with_store(), with_store("other")
    add(c)
    add(other)
    assert c.delete(MINE).status_code == 204
    assert c.get(MINE).json() == {"store": None}
    assert c.delete(MINE).status_code == 404
    assert [i.retailer.owner for i in StockItem.objects.all()] == [other.user]


def test_prices_in_two_currencies_are_not_ranked_against_each_other():
    add(with_store("in", country="IN"), price="10")
    add(with_store("pk1"), price="300")
    add(with_store("pk2"), price="200")
    assert [(r["currency"], r["price"]) for r in find()] == [
        ("INR", "10.00"), ("PKR", "200.00"), ("PKR", "300.00"),
    ]  # fmt: skip


def test_a_long_catalogue_name_fits_and_still_matches():
    p = Product.objects.listed().first() or Product.objects.first()
    p.brand_name, p.review_status, p.is_development_data = "Fixture " * 24, "official_regulatory", 0
    p.brand_name = p.brand_name.strip()
    p.save()
    c = with_store(country=p.manufacturer.country.iso2)
    assert len(p.brand_name) > 160
    assert add(c, brand=p.brand_name)["product"] == p.slug


def test_suggestions_start_with_the_stores_own_country():
    a = Product.objects.select_related("manufacturer").first()
    pk = Country.objects.get(iso2="PK")
    abroad = Country.objects.exclude(pk=pk.pk).first()
    company = type(a.manufacturer)
    rows = {}
    for name, country in (("AAA Fixture", abroad), ("ZZZ Fixture", pk)):
        rows[name] = Product.objects.create(
            brand_name=name, generic=a.generic, review_status="official_regulatory",
            manufacturer=company.objects.create(name=f"{name} Co", country=country),
        )  # fmt: skip
    c = with_store()
    names = [r["name"] for r in c.get(f"{MINE}suggest/?q=fixture").json()["results"]]
    assert names.index("ZZZ Fixture") < names.index("AAA Fixture")
    url = f"{MINE}suggest/?q=fixture&country={abroad.iso2}"
    names = [r["name"] for r in c.get(url).json()["results"]]
    assert names.index("AAA Fixture") < names.index("ZZZ Fixture")


def test_a_nul_character_never_reaches_the_database():
    from apps.marketplace.stores import _squash

    assert _squash("a\0b  c") == "ab c"
