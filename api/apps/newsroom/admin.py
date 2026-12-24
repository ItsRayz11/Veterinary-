from django.contrib import admin

from .models import NewsItem, NewsSource


@admin.register(NewsSource)
class NewsSourceAdmin(admin.ModelAdmin):
    list_display = ("name", "country", "type", "enabled", "last_ok_at", "last_error")
    list_filter = ("country", "enabled")
    search_fields = ("name", "url")

    def has_delete_permission(self, request, obj=None):
        return False  # switch it off instead: deleting would erase history and be re-added


@admin.register(NewsItem)
class NewsItemAdmin(admin.ModelAdmin):
    """Read only: items change through the pipeline and the review panel, which audit it."""

    list_display = ("title", "source", "status", "kind", "clinical", "finished_at")
    list_filter = ("status", "kind", "clinical")
    search_fields = ("title", "url")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
