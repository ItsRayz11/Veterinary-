from django.urls import path

from . import browse, dosing, views

urlpatterns = [
    path("generics/", views.GenericList.as_view()),
    path("generics/<slug:slug>/", views.generic_detail),
    path("generics/<slug:slug>/dosing/", dosing.generic_dosing),
    path("products/", views.ProductSlugList.as_view()),
    path("products/<slug:slug>/", views.product_detail),
    path("companies/", views.CompanySlugList.as_view()),
    path("companies/<slug:slug>/", views.company_detail),
    path("countries/", views.countries),
    path("species/", views.species_list),
    path("species/<slug:slug>/", browse.species_detail),
    path("drug-classes/", browse.drug_class_list),
    path("drug-classes/<slug:slug>/", browse.drug_class_detail),
    path("indications/", browse.indication_list),
    path("indications/<slug:slug>/", browse.indication_detail),
    path("countries/<str:iso2>/", browse.country_detail),
]
