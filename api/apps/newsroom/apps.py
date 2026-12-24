from django.apps import AppConfig


class Config(AppConfig):
    name = "apps.newsroom"
    default_auto_field = "django.db.models.BigAutoField"

    def ready(self):
        from django.db.models.signals import post_save

        from apps.content.models import Article
        from apps.opportunities.models import Job, Scholarship

        from .sync import on_output_saved

        for model in (Article, Job, Scholarship):
            post_save.connect(on_output_saved, sender=model, dispatch_uid=f"newsroom-{model}")
