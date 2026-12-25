from django.urls import path

from . import views

urlpatterns = [
    path("my/records/", views.records),
    path("my/records/<int:pk>/", views.record),
]
