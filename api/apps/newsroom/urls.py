from django.urls import path, re_path

from . import views

urlpatterns = [
    path("staff/newsroom/", views.overview),
    path("staff/newsroom/settings/", views.newsroom_settings),
    path("staff/newsroom/sources/", views.sources),
    path("staff/newsroom/sources/<int:pk>/", views.source_update),
    re_path(
        r"^staff/newsroom/countries/(?P<iso2>[A-Za-z]{2}|INT)/(?P<action>pause|resume)/$",
        views.country_switch,
    ),
    path("staff/newsroom/items/", views.items),
    path("staff/newsroom/items/<int:pk>/", views.item_detail),
    re_path(r"^staff/newsroom/items/(?P<pk>\d+)/(?P<action>retry|take-down)/$", views.item_action),
]
