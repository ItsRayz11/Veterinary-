# Clinical Governance

Positioning: **Veterinary clinical reference and decision-support**, not an "AI veterinarian". Audience is veterinary professionals and students.

## Non-negotiables
1. No dose, withdrawal period, contraindication, interaction, price, or registration is published without >= 1 linked Source.
2. Nothing clinical that was scraped, imported, or AI-extracted is published automatically. It lands in staging and needs human approval. The one exception is low-risk newsroom content (see the last section).
3. AI never generates or arithmetically computes clinical values. Arithmetic is deterministic code. If no verified data: "Verified information is currently unavailable."
4. Edits to published clinical data create a new revision; history is never overwritten. Audit log records who, what, why, source.
5. Seed/dev data is labeled `DEVELOPMENT DATA - NOT CLINICALLY VERIFIED` in the UI and cannot carry a verified status.

## Verification states
| State | Public? | Meaning |
|---|---|---|
| community_submitted | No | User submission in moderation |
| needs_verification | No | Flagged or unsupported |
| source_found_pending_review | No (admin only) | Source attached, awaiting reviewer |
| manufacturer_supplied | Yes, labeled | From company literature; not independently verified |
| official_regulatory | Yes, labeled | From a regulator/registered label |
| expert_reviewed | Yes, labeled | Checked by a qualified reviewer |
| verified | Yes | Source + qualified veterinarian reviewer approval |
| deprecated / archived | Archived view only | Superseded or withdrawn, kept for history |

Dose records need `verified`, `expert_reviewed`, or `official_regulatory` to feed the calculator. Withdrawal data: only `official_regulatory` or `verified`.

## Roles
Company representatives may submit product/price updates but cannot set clinical statuses. Only Veterinarian Reviewer (and above) can move a clinical record to `verified`/`expert_reviewed`. No self-approval: reviewer != submitter.

## Automatic publishing and dose drafts (owner decision, 2026-12-25)
- The daily `autopilot` task (`apps/automation/autopilot.py`) approves the mapping and first batch of a source whose terms the owner accepted when at least 90% of its records pass the checks, publishes later updates, and lists new applications of an opened country. It touches only names, companies, products and registrations.
- Doses are drafted from FDA-approved labels by `manage.py draft_label_doses` (`apps/ingestion/label_doses.py`): approved product, one active ingredient, one species, one dose rate. Every draft is `source_found_pending_review` with the label excerpt and link, invisible to the public and the calculator until a veterinarian reviewer approves it. A daily total that the label splits in two is stored as one portion every 12 hours and says so. `--refresh` corrects drafts still waiting and never touches a reviewed dose.
- Bulk status changes go through `set_review_status` one record at a time, need a reason, and keep every rule above. "Publish as official listing" refuses clinical records.
- The dose calculator's medicine picker (`/generics/<slug>/dosing/`) returns calculator-ready doses only, and a strength only when the source states mass per mL. With no reviewed dose it says so and leaves the rate empty.

## Label pictures and withdrawal wording (2026-12-25)
- `manage.py read_labels us|uk` (`apps/ingestion/label_facts.py`) reads the official US label (DailyMed) or the UK summary of product characteristics. The link and the pack pictures show at once: they are listing facts.
- The withdrawal wording is copied word for word into `WithdrawalStatement`, never summarised or turned into a number, and waits in the review queue. Nobody sees it until a veterinarian approves it. If the label changes, or stops saying it, the text goes back to review.
- Nothing is stored when the label is unclear: several brands in one label, two labels that disagree, two withdrawal sections, or a very long passage. The page then links to the document.

## Calculator rules
Show inputs, formula, steps, source, assumptions, reviewed date. Reject impossible values (negative/zero weight, out-of-range species weight, unit mismatch). Warn when result exceeds the sourced maximum dose. Never round in a way that changes the dose by more than the display precision; store full precision. A small result keeps three significant digits, so it is never shown as 0.00.

The only coefficients in the calculation engine are those of two published formulas, resting energy (AAHA 2021) and body surface area for dogs and cats (MSD Veterinary Manual); each names its source under "Formula and steps". Limits, blood volumes, energy factors and rates are typed by the reader.

## Every clinical page shows
Sources section, and a (?) button that gives the review status and date of each record. By the owner's decision (2026-12-25) the status is not printed on the page; only test data and withdrawn records keep a visible badge. The (?) must always state the true status, and an application is always labelled "Application" on the page. By the owner's decision (2026-12-25) explanations of what a page is (decision support, official listing, no interaction found) sit behind a (?) button beside the title or status instead of in a box, and the general disclaimer (for licensed professionals; not a substitute for clinical judgement or the product label) is on the home page only. Warnings about the reader's own result, such as a dose above the sourced maximum or an interaction that was found, stay visible.

## Change control
Dose/withdrawal changes show old vs new, source, reviewer, date. Regulatory withdrawals/alerts can be fast-tracked but still require a source.

## Imported, not reviewed (owner decision, 2026-09-30)
Catalogue records created by an import (generics, companies, products from a public regulator list) carry the status `imported_unverified`. By the owner's decision they are **listed on the public site** (search, drug, product, company and country pages) with a (?) button that says the record is not reviewed, `noindex` on their pages, and no place in the sitemap. The switch is `SHOW_UNVERIFIED_IMPORTS`.
Limits that do not change: this applies only to catalogue names, never to doses, withdrawal periods, interactions, clinical notes or prices; the assistant and the interaction checker use reviewed records only; an application is never shown as a registration; a reviewer can still promote a record (a public status needs a linked source, sign-off needs a veterinarian reviewer). Legal review of the source's terms is still outstanding (`DATA_SOURCES.md`, `INGESTION.md`).

## Newsroom: low-risk content without a person (owner decision, 2026-12-23)
Jobs, scholarships, admissions, events, university and livestock-sector news, and links to books and past papers may go live after the newsroom's own checks, with no human review ([NEWSROOM.md](NEWSROOM.md)). Each page says it was published automatically and links to its source.
Limits that do not change: anything a reader could act on medically or for food safety (doses, treatment, diagnosis, vaccines, outbreaks, recalls, withdrawal periods, residues) is held until a veterinarian reviewer approves it. `Article.objects.public()` enforces this: a clinical article without a reviewer is never public. The newsroom never writes to clinical, drug, product or price records.

## Fluid rates by animal
`web/src/lib/calc/species-rates.ts` holds published maintenance fluid rates with their source links. A row stays hidden until a veterinarian has checked it and its `reviewedOn` date is filled in.

## Vaccination and deworming schedules
Schedules are clinical content. Drafts are copied from a named document, keep its wording on timing, and state in their notes what the document leaves open. They are offered to users only as Expert reviewed or Verified; "Official regulatory source" is not enough. A person cannot approve a schedule they added themselves. Reminders a user types in are that user's own note, not VetSphere advice.
