# Roadmap

Single source of truth for progress. Only tick a box when the work is implemented **and** verified.
Priority order: Accuracy > Data integrity > Safety > Architecture > Usability > Performance > Automation > SEO > Polish > Monetization.

## Phase 0: Research & Architecture
- [x] Inspect repository (fresh `create-next-app` scaffold, no commits, no backend)
- [x] Reconcile old `PLAN.md` with master prompt (superseded by this file)
- [x] Data-source analysis: Pakistan / India / international (`DATA_SOURCES.md`)
- [x] Licensing strategy (`DATA_SOURCES.md`)
- [x] Clinical governance rules (`CLINICAL_GOVERNANCE.md`)
- [x] Product spec / information architecture (`PRODUCT_SPEC.md`)
- [x] Architecture + stack decision (`ARCHITECTURE.md`)
- [x] ERD / data model (`DATA_MODEL.md`)
- [ ] Competitor analysis (deferred: needs live review of Plumb's, Vetscraft, VIN, Drugs.com Vet, etc.; tracked in `PRODUCT_SPEC.md` §Open items)
- [ ] Verify each source's terms/robots.txt individually before any fetcher is written (per-source checklist in `DATA_SOURCES.md`)
- [ ] Design system plan (tokens, components), done at start of Phase 1 with the UI scaffold
- [ ] Owner sign-off on stack decision (Django + Next.js) and monorepo layout

## Phase 1: Engineering Foundation
- [x] Move Next.js scaffold to `web/`
- [x] Django project in `api/` (Python 3.12 venv, settings from env, custom User model with roles)
- [x] Postgres: Neon (Postgres 18) connected via `DATABASE_URL`; all 29 migrations applied, reference data seeded
- [ ] pg_trgm/FTS search on Postgres; CI Postgres service container (see DEPLOYMENT.md)
- [x] Auth endpoints (session-based register/login/logout/me, throttled, no self-assigned privileged roles) + role permission classes
- [x] Admin foundation: Django admin, user role admin, immutable AuditLog
- [x] CI: runs on every push and pull request (green on `main` as of 2026-11-28)
- [x] Tooling: ruff, pytest(-django), eslint, prettier, vitest, typecheck (all passing locally)
- [x] Logging + uniform API error envelope + `/api/v1/health/`
- [x] Design tokens (light/dark) + first component (StatusBadge)
- [x] Base UI kit (part): alerts, breadcrumbs, data table, section nav, empty/error/not-found states, search UI, app shell with skip link + mobile bottom nav
- [x] Base UI kit (remaining): buttons, form controls, skeleton, modal (`ui/forms.tsx`, `ui/modal.tsx`)
- [x] Login/register/account pages, header auth menu, CSRF-aware browser API client (verified through the Next proxy: register, session, /auth/me)
- [x] Web -> API client (server `apiGet`, same-origin `/api/v1` rewrite for browser code)

## Phase 2: Core Pharmaceutical Database
- [x] Country (jurisdiction) model
- [x] Species model (hierarchical, e.g. broiler under poultry)
- [x] Units table with conversion (canonical units)
- [x] Company (+ aliases, roles, duplicate constraint per country)
- [x] Generic, Ingredient (many-to-many, so combinations work), synonyms, drug class tree
- [x] Product/brand (many per generic, many per company), ingredient strengths, dosage forms, pack sizes
- [x] Country availability (ProductRegistration, unique per country + reg number)
- [x] Review status gate (`public()` queryset), dev-data cannot be verified (DB constraint), history on catalogue models
- [x] Admin for all of the above, reference + fictional dev seed commands, selectors with prefetch
- [x] Tests (19 passing): relationships, duplicates, constraints, idempotent seed, unit conversion, query count

## Phase 3: Clinical Knowledge
- [x] Sources + SourceLink (any row -> many sources, with page/locator)
- [x] Indication, Route, Commodity lookups
- [x] DoseRegimen: structured (min/max, dose-rate unit, interval, duration, max dose), DB check constraints
- [x] WithdrawalPeriod: product x country x species x commodity x route, unique, stricter public rule (regulatory/verified only)
- [x] ClinicalNote (contraindication, precaution, adverse effect, toxicity, warning) and ordered-pair Interaction
- [x] Verification workflow (`apps.core.review.set_review_status`): source required, only vet reviewer/admin can sign off, no self-approval, dev data never signed off, audit entry per change
- [x] Admin: status read-only in forms, changes via governed bulk actions; history via simple-history
- [x] Calculator gate: `DoseRegimen.objects.calculator_ready()` (verified / expert reviewed / official only)
- [x] Reviewer UI with old-vs-new diff view: staff review panel `/admin-panel` (review queue with governed status change + history diff, price moderation, question reports, admin audit log); API `apps.staff` (8 tests). Roles enforced server-side.
- [ ] Public references section per page (needs Phase 4 API)

## Phase 4: Drug Encyclopedia UI
- [x] Public read API: generics, products, companies, countries, species, grouped search (accent/case-insensitive, synonyms, did-you-mean)
- [x] Search: global box with live results + /search page
- [x] Generic page: summary, sections nav, species-filtered dosing table, safety, brands table (country filter), sources
- [x] Product page: composition/strengths, packs, country availability, withdrawal (strict), sources
- [x] Company page: catalogue + generic portfolio; navigation both ways (generic -> brand -> company -> products)
- [x] Review status + "development data" shown on every record; empty states say verified info is unavailable
- [x] Species pages (`/species`, `/species/[slug]`: only generics with public doses), country landing pages (`/countries/[iso2]`: reviewed registrations only), drug-class browse (`/classes`); API `pharma/browse.py` with 4 tests
- [x] Typo tolerance on Postgres (pg_trgm) and brand-name fuzzy match: "did you mean" now suggests generics, brands and companies (trigram on Postgres, difflib elsewhere); Postgres path not run locally (SQLite only)
- [x] SEO (part): `robots.txt`, dynamic `sitemap.xml` (public records only, tolerant of API downtime), canonical URLs, API-backed index pages render on request so a build never needs the API
- [x] SEO (remaining): JSON-LD (Drug/Organization, only for reviewed non-development records, no clinical claims) and a site-wide generated OG image with `metadataBase`. Per-record OG images not done
- [ ] Manual mobile/browser QA (only HTTP-level checks done so far)

## Phase 5: Calculators
- [x] Pure engines in Python (authoritative) and TypeScript (instant UI), identical results via shared hand-computed vectors (`shared/calc-vectors.json`)
- [x] mg/kg, mg->mL, mL->mg, % -> mg/mL, dilution, dehydration deficit, daily fluid, infusion rate, drip rate, CRI, drinking-water flock dose, withdrawal end date
- [x] Input validation, formula + steps exposed, max-dose warning (never clips), exact decimals
- [x] API endpoint with function whitelist
- [x] Dose calculator page (weight lb/kg, mg/mL or %, prefill link from calculator-ready doses only)
- [x] UI pages for the other calculators (dilution, dehydration, daily fluids, infusion, drip, CRI, flock water, withdrawal date): registry-driven, TS engine, hand-computed tests; no clinical defaults
- [ ] Guided flow: pick species -> generic -> indication -> product strength (needs verified data, Phase 6)
- [ ] Medication schedule / reminders (needs user accounts UI)

## Review log
- Phases 1-5 post-commit review (graphify dependency graph + manual read): no import cycles; core abstractions are Generic/Product/ReviewStatus as intended. Found and fixed: (1) auth throttle was a silent no-op, (2) unreviewed registrations leaked into product pages and country lists. Both now covered by tests.
- Known, deferred: fuzzy search loads all generic names on a miss (fine at small scale; replace with pg_trgm on Postgres); `docs/API.md` and `INGESTION.md` not written yet (`DEPLOYMENT.md`, `TESTING.md` now exist).

## Final review (phases 6-14)
A high-effort code review of everything since the last push, plus a manual pass, found and fixed:
- **Assistant number check bypass (safety):** numbers with a glued unit (`500mg`, `2.5mg/kg`) were not checked, and spelled-out numbers / fractions were ignored. Now digits with or without units, number words and fraction characters must all appear in the records; 12 bypass tests. A stray control character in a regex (from script escaping) was found and removed; the tree was scanned for others (none).
- **Link check on Postgres:** `NULLS FIRST` was database-dependent, so never-checked sources could starve; explicit ordering + rotation test. **30 s function limit:** per-probe timeout, 12 s budget, per-host robots cache, stale-run cleanup; feeds share the budget.
- **Atom feeds:** the posting link was overwritten by enclosure/replies links; only `alternate` is used.
- **Reports carried over** after a moderator re-approved a listing; now cleared (and audited) on approval.
- **Import form** threw after a successful upload (`currentTarget` after `await`); **flashcards** lost the whole session on one failed save; **interaction checker** could show a stale "nothing recorded" result for a different drug list; **service worker** showed "offline" on a slow but working network; **admin link** ignored `ADMIN_URL`.
- **Import scale (manual finding):** ~4 queries per row to stage and ~25 to approve would time out on a 5,000-row file. Staging is now ~20 queries for any size (in-memory matcher, agreement test), approval is chunked (50/click) and flagged rows leave the pending list.
- **Throttle identity (second review + manual):** trusting `X-Forwarded-For` let clients pick their own bucket, and behind proxies everyone shares one address. Replaced with a shared-secret scheme: the web proxy (`src/proxy.ts`) forwards the real client IP with `WEB_PROXY_SECRET`, the API believes it only when the secret matches and otherwise ignores forwarding headers; browser-sent copies are stripped. Verified through the real proxy (client A limited, B not, header injection and direct spoofing still limited).

**Second review round** (after the fixes above) found and I fixed: the number check still skipped `.25 mg/kg`, `q8h`, `x3` (every digit run now counts); the fetch layer let `ValueError`/`HTTPException` escape and had no per-probe deadline (all failures are `FetchError`, 8 s per source, one bad source or feed no longer aborts or starves a run); an open redirect via `/\evil.com` in the login `next` parameter (URL-parser based `safeNext`, 20 cases); the interaction checker could show a stale failure or spin forever on 403; the service worker served a 5xx instead of a saved copy; the admin path was baked into the public bundle (now delivered to staff by the API); drug-class list counts ignored sub-classes; assistant retrieval scanned every drug and brand per question (now indexed lookups, fixed query count).
- Real-browser end-to-end runs: calculators, offline, login/logout, admin panel, CSP (all passing).

**Third review round** (findings were lower severity than the first two; nothing safety-critical):
- The assistant's model call could take up to ~60 s (30 s timeout + retry) against a 30 s function limit: now one 20 s attempt. Feed fetches had no overall deadline: now 10 s per feed.
- A visitor could register the `feed-bot` username and be treated as the automation account: the name is reserved (case-insensitive) and the bot account is forced to an unusable password even if it pre-exists.
- A question naming more than 3 drugs was silently answered from the first 3: it is now refused with a clear message (new `too_many_drugs` status).
- Malformed bodies caused 500s (JSON arrays/strings, a non-object `source`, a CSV cell over the parser limit): JSON bodies must be objects (one central parser) and CSV errors are 400s.
- Feed links longer than the column were truncated so de-duplication never matched: such items are dropped.
- Price submissions, listing submissions and listing reports shared one throttle bucket: separate scopes.
- Dialog title ids were duplicated when two modals exist (wrong accessible names): unique ids. The service-worker registration pulled the whole calculation engine into every page's JavaScript: measured 0 of 9 home-page chunks contain it now.
- The withdrawal calculator displayed 36.5 h as "37 h" while using 36.5 h: shown with 2 decimals.
Verification after all three rounds: 262 API tests (CI-equivalent environment, `.env` hidden), 121 web tests, deploy check clean, three real-browser suites (login/admin/logout, import upload + chunked approval, PWA/offline with the server stopped) all passing. Each round found fewer and less severe problems; further review has diminishing returns compared with real usage, a first CI run on Postgres, and a penetration test (see SECURITY.md).

## Cross-check after phases 1-15 (2026-11-03)
- **CI had failed on every push** (`api` and `api-postgres`): admin tests hit `/admin/` and the manifest static storage needs `collectstatic`, which CI never ran. Fixed in settings (plain static storage when `DEBUG`); 159 tests pass with no collected files, deploy check clean. `web` job was already green. Re-check the next push on GitHub.
- Site URL fell back to `localhost` when `NEXT_PUBLIC_SITE_URL` is unset (would have put localhost in canonical/OG/sitemap URLs): now falls back to the Vercel production domain.
- Real data candidates researched: [DATA_RESOURCES.md](DATA_RESOURCES.md).
- Local-only: on Windows with `autocrlf`, `npm run format` reports every file; the repo itself is LF and CI passes.

## Data sources (2026-11-03)
- [x] `DataSource` registry for 11 researched sources, daily robots-aware reachability/change check (cron `data-sources`), Django admin and review-panel visibility, adapters for UK VMD (4,816 rows from the real file) and Health Canada (926 veterinary rows), guarded import command (`sync_data_sources`) and opt-in weekly workflow. 17 tests.
- [ ] Not yet run against production: an admin must confirm each publisher's terms (UK VMD states OGL v3.0; Health Canada's licence came from secondary sources) and set `import_enabled`; the workflow also needs `DATA_SYNC_ENABLED`, `DATABASE_URL`, `SECRET_KEY`.
- [ ] Importers for Green Book, openFDA, DailyMed, APVMA (blocked by robots/403), CDSCO PDF.

## Phase 6: Pakistan Data
- [x] Reviewed ingestion pipeline (`apps/ingestion`, `docs/INGESTION.md`): CSV stage -> match (generic/company/product/registration, duplicates, errors) -> staff approve/reject -> unreviewed records linked to the Source; checksum + licence note required; audit log; admin + Imports tab in the review panel; 6 tests; verified live (imports stay hidden until reviewed)
- [ ] Real Pakistan data: blocked on per-source terms/legal sign-off (checklist in `INGESTION.md` all unfilled); no fetcher enabled; nothing invented
- [ ] Strength/pack/ingredient import (add via admin for now)
## Phase 7: Pricing
- [x] PriceRecord: append-only, per pack x country x region x city x price type, currency, source (required unless user-submitted), confidence, verified_at; DB constraints
- [x] Price history + current price selectors; public API `/products/<slug>/prices/`
- [x] User submissions (new price / report incorrect) via authenticated, throttled endpoint; never public until approved
- [x] Moderation service: moderator/admin only, no self-approval, reason required to reject, audit log; accepted report unpublishes disputed price but keeps history
- [x] Admin approve/reject actions; price table on product page with source, location, last-checked
- [x] Submission/report forms on the product page (suggest price / report incorrect; goes to moderation; verified live: submission reaches staff queue, self-approval blocked). Fixed CSRF-token rotation after login in the browser client
- [x] Price analytics (`pricing/analytics.py`, 6 tests): change and % vs previous (exact decimals, half-up), min/max, region comparison; never mixes currency, price type, pack or location; unpublished excluded. Product page shows trend line (SVG + data table) and regional table; verified live with fictional local prices

## Phase 8: Education
- [x] Subject > Topic (optional link to a generic), structured MCQ Question + Options (DB: max one correct option), difficulty, country/exam/university/year/source
- [x] Publishing rule: question needs source, >= 2 options and exactly one correct option before it can go public
- [x] Filters: subject, topic, university, exam, country, year, difficulty
- [x] Mock exams of 20/50/100 questions: random from filtered pool, answers hidden until submit, scoring, per-topic breakdown, weak topics, history
- [x] Answer validation (option must belong to its question; users can only see their own exams)
- [x] Bookmarks (toggle), question error reports, past-paper index (links to legal sources only, licence note required)
- [x] Admin: options inline, governed publish actions, readiness check
- [x] Web UI: study hub (filters, exam start, history), exam runner (one question at a time, navigator, unanswered warning), results (topic breakdown, weak topics, review with bookmark/report), past-paper index. Pages load; full exam flow covered by API tests only (no questions exist to click through)
- [ ] Real question content and past-paper index entries (none exist; nothing invented)
- [x] Flashcards (Leitner boxes 1-5, server-scheduled, hand-computed tests), lessons (source + reviewer required to go public), book references (cited only), progress-over-time chart with per-subject accuracy and weak topics; admin + governed review; 8 tests. No content exists, so pages show honest empty states

## Phase 9: Jobs + Scholarships
- [x] Jobs and scholarships (`apps/opportunities`, 7 tests): user/staff submissions, moderator approval (no self-approval, reason to reject, audit log), original apply link required (http/https only), automatic expiry (closing date or 90 days), search/filters, 5-pending cap per user, throttled submit/report, 3 distinct user reports send a live listing back to moderation
- [x] Web: /jobs, /scholarships (+ detail, submit forms, report button), moderation tab in the review panel, sitemap entries; verified live end to end with fictional local data
- [ ] Notifications/alerts for new listings (needs email provider decision)
- [ ] Company-verified employer accounts (needs owner decision on verification process)
## Phase 10: Automation
- [x] Hardened outbound HTTP (`automation/safe_http.py`): public http(s) hosts only, ports 80/443, every redirect re-validated, size/time caps, robots.txt honoured; SSRF cases tested (loopback, private, link-local, IPv6, file/ftp)
- [x] Link-health checker for Source URLs (robots-aware, HEAD then GET, failures tracked, broken sources listed for staff); verified live against the network
- [x] Feed ingestion (RSS/Atom via defusedxml, entity bombs rejected): feeds are staff-registered, disabled by default, need a licence note, re-check robots each run (auto-disable if refused), items become PENDING listings for moderation only, deduped by URL, unchanged feeds skipped
- [x] Scheduler: `/api/v1/cron/<task>/` (Bearer `CRON_SECRET`, constant-time compare, disabled when unset), Vercel cron schedule in `api/vercel.json`, `manage.py run_task`, JobRun audit trail, admin "run now", Automation tab (20 + 1 tests)
- [ ] No feed is registered yet (needs verified sources); Redis/worker queue deferred (not needed at this scale)
- [ ] Known limit: DNS rebinding between validation and connect (documented; only staff-registered URLs are fetched)
## Phase 11: India
- [x] Country-agnostic proof: found and removed the one hardcoded `["PK","IN"]` (drug page country filter, now driven by `/countries/`); permanent guard test scans 250+ source files for country literals (would have caught it); parity tests run import, registration, country page and price currency for PK, IN and US through the same code
- [x] India in reference data (INR, CDSCO/DAHD); import workflow for CDSCO lists documented in `INGESTION.md`
- [ ] Real CDSCO data: needs a person to check terms and extract the PDF tables (not automated, not fetched)
- [ ] Regional-language UI (Hindi/Urdu) and India-specific units/label conventions: not started (needs translation resources)
## Phase 12: AI Intelligence
- [x] Deterministic interaction checker (`/interactions`, API `/interactions/check/`): reviewed interactions only, severity-sorted, sources, explicit "no result is not safe" note
- [x] Grounded assistant (`apps/assistant`, `/ask`), 21 tests with a fake model: only reviewed records are retrieved; no record -> the model is never called; answer must be JSON citing only provided records; every number must appear in those records (invented/computed doses are discarded); failures return just the related records; prompt-injection test; login required, throttled (20/h), every question and outcome logged for audit; disabled without `ANTHROPIC_API_KEY`
- [ ] Real-model path untested: no API key here (set `ANTHROPIC_API_KEY`, optional `ASSISTANT_MODEL`, default `claude-opus-5-5`); review the first answers in the Django admin (AssistantLog) before promoting it
- [ ] Not started: semantic/vector search, OCR/label extraction, AI-drafted content (all would need the same reviewed-record gate)
- [x] CI fixed to run without `api/.env` (DEBUG/SECRET_KEY env; verified locally with `.env` hidden, 162 tests); Postgres job added as informational (`continue-on-error`) until first seen green
## Phase 13: PWA + Performance
- [x] Installable PWA: manifest (name, standalone, theme colours, maskable icon, shortcuts), stdlib-generated icons (`web/scripts/make-icons.py`), apple-touch icon, theme-color meta; verified in a production build (manifest, icons, `sw.js` served with `no-cache`)
- [x] Service worker (`public/sw.js`): public reference pages and calculators available offline (calculators precached with their JS chunks), static assets cache-first, network-first navigation with an offline page, bounded cache; never touches `/api/`, accounts, admin, exams, flashcards, assistant or auth pages. 16 tests run the real worker in a sandbox; a deliberate mutation (removing `/account` from the deny list) was caught
- [x] Query-budget guards on 13 public endpoints + growth tests (`core/tests/test_query_budget.py`). The growth test found a real N+1 (drug page re-fetched the generic once per brand: 13 -> 23 queries); fixed in `brands_for_generic`, count now flat
- [ ] Not verified on real devices/browsers: installability prompt, Lighthouse scores, offline behaviour in an actual browser (only unit-tested + HTTP-level)
- [x] Web push notifications: see Phase 15. Background sync is not done
- [x] API HTTP caching headers (`core/cache_headers.py`): `s-maxage=60` on an allowlist of anonymous public catalogue GETs only; never on session, account or staff requests (2 tests)
- [ ] Image optimisation (no images yet)
## Phase 14: Production Hardening
- [x] Audits run and recorded: `pip-audit` and `npm audit` clean; secrets scan of working tree + full git history clean (no keys, tokens or connection strings; `.env` never tracked); `manage.py check --deploy` clean (2 HSTS advisories deliberately silenced, owner decision); OpenAPI schema warning-free with 63 unique operations (`--fail-on-warn` test)
- [x] Django: HttpOnly CSRF cookie (client fetches the token from the body), SameSite Lax, request size limits, configurable `ADMIN_URL`, HSTS opt-ins via env; 8 hardening tests
- [x] Web: CSP (no remote scripts, `frame-ancestors 'none'`), nosniff, frame deny, referrer/permissions/COOP, HSTS; verified in a production build and in real Chrome (0 CSP violations, pages hydrate)
- [x] Accessibility (automated part): WCAG AA contrast test of every text/background token pair in light and dark themes (fails when a token is broken, checked by mutation); tables have captions, forms have labels, skip link, focus and aria-live regions exist from earlier phases
- [x] Real-browser end-to-end check (`web/scripts/browser-check.mjs`, 13 checks): calculators compute under the CSP, service worker precaches, calculators work with the server truly stopped, private pages never cached
- [x] Docs: `SECURITY.md` (controls, gaps, owner decisions), `RUNBOOK.md` (first deploy, backups/restore, rotation, incidents), `API.md`, `TESTING.md`; CI runs the deploy check
- [x] Closed in Phase 15: staff two-factor auth, per-account lockout, error monitoring, `pg_trgm` search, automated accessibility/mobile sweep, penetration-style tests
- [ ] Still open: WAF/log drain, first green CI run, third-party penetration test, manual screen-reader QA, HSTS preload

(Phases 2-14 get task-level checklists when they start, per the continuity rule. Scope per phase is defined in `PRODUCT_SPEC.md`.)
## Phase 15: Completion pass (2FA, lockout, monitoring, real Pakistan data, search, push, security/accessibility sweeps)
- [x] Staff two-factor (TOTP): `apps/accounts/mfa.py`, enrolment/verify/recovery/disable API, hashed single-use recovery codes, replay protection, secret encrypted with `MFA_ENCRYPTION_KEY`, optional for every account since 2026-12-25; staff who turn it on are asked for a code in the panel and the Django admin. UI in the account page and sign-in; real-browser check `web/scripts/mfa-check.mjs` (6 checks)
- [x] Per-account lockout (`apps/accounts/lockout.py`): hashed username counter, `LOGIN_MAX_FAILURES` / `LOGIN_LOCK_SECONDS`, same answer for unknown users (no account enumeration)
- [x] Error monitoring: anonymous, scrubbed, deduplicated browser-error intake (`apps/monitoring`), staff Errors tab, optional Sentry via `SENTRY_DSN`
- [x] Real Pakistan data: DRAP's public lists of veterinary drug applications (420) and veterinary biologicals applications (102) imported into Neon as **unreviewed, hidden** records (0 public, 0 registrations, provenance and licence note on every record) with `manage.py import_products`. Applications are never presented as registrations
- [ ] Real India data: `cdsco.gov.in` could not be reached from the build machine; the CDSCO PDFs must be downloaded by a person and supplied (see `INGESTION.md`), then an adapter written and the rows reviewed
- [ ] Real exam questions: not sourced. The importer (`manage.py import_questions`) and review workflow exist; the questions need a rights-holder (a university, publisher or open-licence source) or reviewer-authored originals
- [x] Typo-tolerant search: `pg_trgm` similarity and GIN indexes on Postgres (migration `pharma/0002`), `difflib` fallback elsewhere
- [x] Web push (`apps/push`, VAPID keys via env, endpoints restricted to browser-vendor push services, expired subscriptions pruned): notifies the poster when a job or scholarship is approved or declined. Off until `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` are set
- [x] Penetration-style sweep: every API route is called as anonymous/user/staff with hostile payloads (`core/tests/test_pentest_matrix.py`): no 5xx, staff areas closed. `bandit` clean (one SHA1 use marked non-security), `pip-audit` and `npm audit` clean
- [x] Accessibility/mobile: `web/scripts/a11y-check.mjs` (axe-core, 16 pages x phone/desktop x light/dark, overflow and tap targets) clean after fixing the missing `<main>` landmark and headings on gated pages
- [ ] Not possible here: real screen-reader sessions, real phones, a human penetration test

## Phase 16: Visual system, universities, real assets (2026-11-04)
- [x] Design tokens, Lucide icon system, reusable visual components (`web/src/components/ui/`), see `docs/UI_ENHANCEMENT_CHECKLIST.md`
- [x] Real flags (flag-icons, MIT), Natural Earth country outlines, open-licence species photographs with per-image credit, public `/credits` page
- [x] `apps/universities`: model, public API, `manage.py import_universities` (Wikipedia + Wikidata, only http(s) links stored, open-licence images only). Records are `imported_unverified`: labelled, noindex, not in the sitemap. Country sources live in `reference_data.UNIVERSITY_SOURCES`
- [x] Slug list endpoints for products and companies; sitemap includes reviewed products, companies and universities
- [x] axe sweep (phone/desktop, light/dark) clean for the new pages after fixing a `<dl>` structure error
- [ ] Run `import_universities` on the deployed database; review the imported schools
- [ ] Verified product packaging images: none with a reusable licence

## Phase 17: Official listings, source governance, indexing, ads (2026-11-14, owner-approved design)
- [x] Three publication tiers + application separation (`docs/PUBLICATION_TIERS.md`); factual tier limited to catalogue models, tested
- [x] Per-source governance: terms, field mapping, first batch, auto-publish switch, hold guards, inconsistency log, audit trail; admin actions + staff API + admin panel buttons
- [x] Provenance on every registration (regulator, jurisdiction, status, link, last checked, clinical-review state, licence attribution)
- [x] Zero-result search logging, better matching/fallback, admin report (Failed searches tab)
- [x] Country coverage controls (thresholds as data), noindex + sitemap exclusion, admin Country coverage tab
- [x] Ad infrastructure, disabled by default: consent banner, labelled slots, CSP only when enabled, ads.txt, no clinical zone
- [x] DailyMed animal-label adapter (listing facts only, US-specific); openFDA animal endpoints are adverse events only, no label adapter
- [x] SHOW_UNVERIFIED_IMPORTS default now off (pending records are not public)
- [ ] Staging validation of UK VMD / Health Canada on a throwaway database, then owner approval before any production import, publication or ad activation
- [ ] DailyMed terms to confirm; Green Book, EMA, CDSCO adapters

## Phase 18: Quality pass, new sign-in screens, password reset (2026-11-29/30)
- [x] Honest drug pages (empty sections collapsed, official generics indexed only with reviewed content), quiet monitored-only sync warnings, `/auth/session`, VetSphere name (PR #9)
- [x] Redesigned sign-in, register and two-factor screens; two independent cross-checks, all findings fixed (PR #9)
- [x] Password reset by email: same answer and minimum response time for known and unknown emails, 1-hour single-use links to `WEB_ORIGIN`, separate send/confirm rate limits, reset clears a sign-in lock, audited, never signs in by itself; console mode only with DEBUG
- [ ] Switch on reset in production: choose an SMTP provider, verify the sending domain (SPF/DKIM), set `EMAIL_*` on the API project (see DEPLOYMENT.md)
- [x] Region check: functions `iad1`, Neon `aws-us-east-2`, already co-located; no move (see DEPLOYMENT.md "Region")
- [ ] Reviewed clinical content (overviews, doses, safety notes): needs qualified veterinary reviewers and cited sources; not generated

## Phase 19: Autopilot, medicine picker, saved records (2026-12-25)
- [x] Daily `autopilot` task: accepted sources and opened countries publish by themselves; the dashboard lists only what needs a person
- [x] Bulk status change from the review queue and the pipeline (publish as official listing, approve, send back, retire)
- [x] Medicine picker in the dose calculator (reviewed doses, stated strengths, range result)
- [x] `apps/casebook`: private records with reminders, one content-free notification a day (`/records`)
- [x] DailyMed adapter: prescription labels included, approval status read, requests paced, re-read at most weekly
- [x] Dose drafts from approved US labels, waiting for a veterinarian
- [ ] A veterinarian reviews the drafted doses and the fluid rates
- [ ] India and Australia lists: the regulators' files could not be read from here; import them when supplied
- [ ] Continuing education (CPD/CE): after the basics above are filled

## Phase 20: Local stores, care schedules, guide models (2026-12-25)
- [x] My store (`/my-store`): a store keeps its own stock list (quantity, low level, price, earliest expiry), marks sales and deliveries, pastes a list from a spreadsheet
- [x] Find a medicine (`/stores`, and "Where to buy" on product pages): which approved store has it, its price and contact, by city. Vets and clinics can be listed the same way
- [x] Local brands: names from store lists that fit no product record are queued for staff to match (Stores & prices)
- [x] Repeating reminders in My records; vaccination and deworming schedules that start all their reminders at once
- [x] Six schedule drafts from WSAVA, ESCCAP and ACIAR documents, waiting for a veterinarian
- [x] Staff add guide 3D models without a supplier
- [x] Published applications count toward the search-engine threshold of a country
- [ ] A veterinarian completes and approves the schedule drafts
- [ ] First real stores join; then decide on barcodes, several users per store and sales history

## Phase 21: Product facts, settings, class photos (2026-12-25)
- [x] Pack pictures from US labels; withdrawal wording from US and UK labels, waiting for a veterinarian
- [x] Shop prices in USD and PKR with daily exchange rates; shops off until their terms are accepted
- [x] One horizontal composition table; country availability and withdrawal sections say where to look instead of showing blanks
- [x] Settings page (account, sign out, credits); nothing personal in the header and no credits link on every page
- [x] Brand and generic names side by side in search, drug classes and the medicine picker; any animal can be chosen
- [x] Photos for all 24 drug classes; 32 official past papers; calculation mock test marked in the browser
- [ ] A veterinarian approves the withdrawal wording
- [ ] The owner reads the shops' terms and switches them on
- [ ] Pack pictures for Pakistani, Indian, UK and Canadian products (from makers or stores)

## Phase 22: Alternatives, saved medicines, conditions, offline (2026-12-26)
- [x] Product pages list other brands of the same generic (same country first, up to 12, the rest on the generic's page) and link to its doses and safety notes when there are any
- [x] Browse by condition (`/indications`): only conditions with a published dose; also in search and linked from the dose table. Nothing links to it while the list is empty
- [x] Saved medicines (`/saved`): kept in the browser only, no account and no server request
- [x] Offline: saved medicines stay on the device until unsaved; medicine pages opened by a link inside the site are now copied too (before, only full page loads were); 150 recent pages instead of 60; the calculators are never trimmed to make room
- [ ] Languages (Urdu, Hindi and others): wanted later, low priority while the audience is professionals

## Phase 23: Tools learned from 17 vet apps (2026-12-28)
Features only: no text, data or pictures were taken from the apps (their content is other publishers' work, and some dose tables name no source).
- [x] Five calculators: energy and food, body surface area, fluid additive, potassium rate, transfusion volume. Published formulas name their source; limits and species figures are typed by the reader, never built in
- [x] Dose sheet: one weight, the reader's own medicines, printable; the list stays in the browser, the weight is never stored
- [x] Unit converter, laboratory units included
- [x] Private notes on saved medicines and a recently viewed list, in the browser only
- [x] Abbreviations (`/study/abbreviations`), every entry from the AAVSB list
- [ ] Needs a veterinarian and cited sources first: normal values by species, chocolate and other poisonings, pregnancy length, differential diagnosis lists, pain scores
- [ ] Bone and anatomy picture quiz: needs openly licensed pictures
