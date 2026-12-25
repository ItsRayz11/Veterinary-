"""Turn a country's official product list on, from import to public listing, in one step.

    python manage.py open_catalogue ca-health-canada-dpd --confirm-terms
    python manage.py open_catalogue PK --confirm-terms      # applications already imported

Does what an admin does by hand in the source registry: confirm the publisher's terms, approve the
field mapping, import, approve the first batch, and keep later updates automatic. Only names,
companies, numbers and statuses are published (docs/PUBLICATION_TIERS.md), never doses. Running it
twice is safe. `--confirm-terms` states that the owner has accepted the publisher's terms.
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q

from apps.accounts.models import Role
from apps.automation import datasources, publishing
from apps.automation.models import DataSource
from apps.countries.models import Country


class Command(BaseCommand):
    help = __doc__

    def add_arguments(self, parser):
        parser.add_argument("target", help="data source slug, or a country code for applications")
        parser.add_argument("--confirm-terms", action="store_true")
        parser.add_argument("--by", help="admin username recorded in the audit log")

    def handle(self, *args, **opts):
        if not opts["confirm_terms"]:
            raise CommandError("Read the publisher's terms, then add --confirm-terms.")
        admin = self._admin(opts["by"])
        target = opts["target"]
        if len(target) == 2:
            country = Country.objects.filter(iso2=target.upper()).first()
            if country is None:
                raise CommandError(f"Unknown country {target!r}.")
            counts = publishing.publish_applications(
                country, admin, reason="Applications listed at the owner's request"
            )
            self.stdout.write(self.style.SUCCESS(f"{country.name}: listed {counts}"))
            return
        source = DataSource.objects.filter(slug=target).first()
        if source is None or not source.importer:
            raise CommandError(f"{target!r} is not a source that can be imported.")
        if not source.terms_confirmed_at:
            datasources.confirm_terms(source, admin)
        if not source.mapping_approved_at:
            publishing.approve_mapping(source, admin)
        source.import_enabled = True
        source.full_clean()
        source.save(update_fields=["import_enabled", "updated_at"])
        if not source.last_imported_at:
            try:
                datasources.sync_source(source, log=self.stdout.write)
            except datasources.SyncError as exc:
                raise CommandError(str(exc)) from exc
        if not source.first_batch_approved_at:
            try:
                result = publishing.approve_first_batch(source, admin)
            except ValueError as exc:
                raise CommandError(str(exc)) from exc
            self.stdout.write(str(result))
        source.auto_publish = True
        source.save(update_fields=["auto_publish", "updated_at"])
        self.stdout.write(self.style.SUCCESS(f"{source.name} is live and updates itself."))

    def _admin(self, username):
        admins = get_user_model().objects.filter(
            Q(is_superuser=True) | Q(role=Role.ADMIN), is_active=True
        )
        if username:
            admins = admins.filter(username=username)
        admin = admins.order_by("pk").first()
        if admin is None:
            raise CommandError("No matching active admin account.")
        return admin
