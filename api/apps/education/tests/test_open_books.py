import pytest
from rest_framework.test import APIClient

from apps.education.models import BookReference
from apps.education.open_books import BLOCKED_URLS, OPEN_BOOKS, load_open_books

pytestmark = pytest.mark.django_db


def test_books_are_added_once_and_listed_publicly():
    assert load_open_books() == len(OPEN_BOOKS)
    assert load_open_books() == 0
    rows = APIClient().get("/api/v1/study/books/").json()
    assert {r["url"] for r in rows} == {b[2] for b in OPEN_BOOKS}


def test_a_later_deploy_keeps_what_staff_changed():
    load_open_books()
    book = BookReference.objects.get(url=OPEN_BOOKS[0][2])
    book.title, book.is_published = "Edited by staff", False
    book.save()
    load_open_books()
    book.refresh_from_db()
    assert (book.title, book.is_published) == ("Edited by staff", False)
    assert BookReference.objects.filter(url=book.url).count() == 1


def test_every_entry_is_a_valid_https_link_that_fits_the_model():
    for title, authors, url, note in OPEN_BOOKS:
        assert url.startswith("https://")
        BookReference(title=title, authors=authors, url=url, note=note).full_clean()


def test_blocked_sites_are_unpublished():
    BookReference.objects.create(title="Old", url=BLOCKED_URLS[0], is_published=True)
    load_open_books()
    assert not BookReference.objects.get(url=BLOCKED_URLS[0]).is_published
    assert not {b[2] for b in OPEN_BOOKS} & set(BLOCKED_URLS)
