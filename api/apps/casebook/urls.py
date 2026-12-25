from django.urls import path

from . import views

urlpatterns = [
    path("care-schedules/", views.care_schedules),
    path("staff/care-schedule-choices/", views.schedule_choices),
    path("staff/care-schedules/", views.staff_schedules),
    path("staff/care-schedules/<int:pk>/", views.staff_schedule),
    path("my/records/", views.records),
    path("my/records/start-schedule/", views.start_schedule),
    path("my/records/<int:pk>/", views.record),
]
