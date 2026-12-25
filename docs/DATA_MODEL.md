# Data Model (ERD, v0)

Conventions: every table has `id`, `created_at`, `updated_at`; publishable entities add `slug` (unique), `review_status`, `verified_at`. `country`/`species`/`unit` are rows, never enums in code.

```mermaid
erDiagram
  Country ||--o{ ProductRegistration : "registered in"
  Country ||--o{ PriceRecord : ""
  Country ||--o{ WithdrawalPeriod : ""
  Company ||--o{ Product : "marketing authorisation holder"
  Company ||--o{ Product : "manufacturer"
  Generic ||--o{ ProductIngredient : ""
  Product ||--|{ ProductIngredient : "1..n (combinations)"
  Ingredient ||--o{ ProductIngredient : ""
  Ingredient ||--o{ Generic : "single-ingredient generic"
  Product ||--o{ ProductPack : "form x strength x pack size"
  ProductPack ||--o{ PriceRecord : ""
  Product ||--o{ ProductRegistration : ""
  Generic ||--o{ DoseRegimen : ""
  Product |o--o{ DoseRegimen : "optional product-specific label dose"
  Species ||--o{ DoseRegimen : ""
  Indication ||--o{ DoseRegimen : ""
  Route ||--o{ DoseRegimen : ""
  Product ||--o{ WithdrawalPeriod : ""
  Species ||--o{ WithdrawalPeriod : ""
  Commodity ||--o{ WithdrawalPeriod : ""
  Generic ||--o{ Contraindication : ""
  Generic ||--o{ Interaction : "pair"
  Source ||--o{ SourceLink : ""
  DoseRegimen ||--o{ SourceLink : "generic FK: any clinical row"
```

## Pharma core
- **Generic**: name, drug_class, synonyms (separate `GenericSynonym` table for search).
- **Ingredient**: substance (INN-like name, CAS optional). A Generic maps to one or more Ingredients so combinations (e.g. amoxicillin + clavulanate) are modeled, not hacked.
- **Product** (brand): brand_name, manufacturer FK Company, MAH FK Company, product_category, is_biologic. Unique `(company, normalized_brand_name)` to block duplicates.
- **ProductIngredient**: product, ingredient, strength_value, strength_unit (FK Unit), per_unit (e.g. per mL, per tablet).
- **ProductPack**: product, dosage_form FK, pack_size_value, pack_size_unit, GTIN optional. Prices attach here, not to Product.
- **ProductRegistration**: product, country, reg_number, status, dates, source. This is the country-availability table; unique `(country, reg_number)`.
- **Company**: name, normalized_name, `CompanyAlias`, roles (manufacturer/importer/distributor), country, verified flag.

## Clinical (all sourced, versioned, review-gated)
- **DoseRegimen**: generic, product? (label-specific), species, indication, route, dose_min/dose_max (Decimal), dose_unit (Unit, e.g. mg/kg), frequency (structured: interval_hours or times_per_day), duration_min/max + duration_unit, max_dose + unit, country? (null = general reference), notes. CHECK: `dose_min <= dose_max`, positive values.
- **WithdrawalPeriod**: product, country, species, commodity, route, value + unit(hours/days), regimen_note, regulatory_status. Unique `(product, country, species, commodity, route)`. Never stored on Generic.
- **Indication, Route, Commodity, Species**: lookup tables. Species has parent for grouping (poultry > broiler/layer).
- **Contraindication / Precaution / AdverseEffect / Interaction**: per generic, optional species; Interaction stores an ordered pair with CHECK `a_id < b_id`.
- **Unit**: code, dimension (mass, volume, concentration, dose-rate, time, ...), factor to canonical unit. Conversion only through this table.

## Provenance & governance
- **Source**: type, title, publisher, authors, url, doi, country, publication_date, accessed_date, edition, page, license_note, checksum.
- **SourceLink**: generic relation (content_type, object_id) -> Source with locator (page/section/quote). Publishing rule: clinical row needs >= 1 SourceLink.
- **Revision history** on all clinical tables; **AuditLog**(actor, action, object, before, after, at).
- **ReviewStatus** values: `community_submitted`, `needs_verification`, `source_found_pending_review`, `manufacturer_supplied`, `official_regulatory`, `expert_reviewed`, `verified`, `deprecated`, `archived`. Public display allowed only for the last-6 minus archived/deprecated (see governance doc).

## Pricing
- **PriceRecord**: product_pack, country, region, city, currency (ISO 4217), price_type, amount Decimal, source, verified_at, submitted_by, confidence. Append-only; history = query by date. **PriceSubmission** goes to moderation before becoming a PriceRecord.

`PriceShop` is an online shop whose published list is read (`enabled` is off until the owner accepts its terms); `ShopPrice` is one listing matched to a product, replaced on every read. `FxRate` holds dollars per unit for each currency, refreshed daily. `pharma.ProductLabel` holds the official label link and pack pictures per product and country.

## Ingestion
- **IngestionRun**, **RawDocument**(url, fetched_at, checksum, storage ref, license note), **StagedRecord**(entity_type, payload JSON, matched_entity, confidence, status), **ReviewTask**.

## Later phases (sketched only)
Education: Subject > Topic > Question(+Options, Explanation, source), PastPaper, Exam, ExamAttempt. Opportunities: Job, Scholarship (source_url required, deadline drives status). Users: Bookmark, SavedCalculation, MedicationSchedule.

## Open modeling questions
1. Whether DoseRegimen is per-generic with optional product override, or two tables (reference dose vs label dose). Leaning one table with nullable `product`.
2. Vaccines/biologics: separate `Biologic` extension of Product in Phase 6.

## Casebook
`casebook.Record`: a user's own note or saved calculation (kind, title, animal name or tag, species, age and weight as typed, displayed details, notes, `remind_on`). Visible only to its owner; deleted with the account; never logged or shown to staff in the panel.

## Local stores (`apps/marketplace`)
- `Retailer` is also a store or clinic that registered itself: one per account (`owner`), `status` set by staff, `share_stock` set by the owner. A new name, type or website sends an approved store back to pending. The owner can delete the store, which deletes its stock list.
- `StockItem`: one line per brand and pack on a store's own list. `product` is empty until the name fits exactly one listed product of that country, or staff match it. Never public: quantity, low level, expiry date.
- Visitors see a line only while all of these hold (`StockItem.objects.visible()`): store approved, owner shares, line shared, quantity above 0, not expired, counted within 14 days.
- Store prices are the store's own statement with a date. They are not written to `PriceRecord`.

## Care schedules (`apps/clinical`, `apps/casebook`)
- `CareSchedule` is a clinical record: a source and a veterinarian's sign-off are required before anyone can start it, and an edit withdraws the sign-off. `steps` is text, one step a line, checked by `parse_steps`.
- Starting one writes ordinary `Record` rows. A `Record` with `repeat_every`/`repeat_unit` writes its next reminder when it is marked done (`follows` links the two), counted from that day.
