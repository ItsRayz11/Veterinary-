# Deployment and environments

## Database (Neon Postgres)
- Set `DATABASE_URL` in `api/.env` (git-ignored) or the host's secret store. Use the **pooled** connection string with `sslmode=require`.
- Never commit connection strings. If one is pasted into chat, email or an issue, rotate the password in the Neon console.
- Schema is applied with `python manage.py migrate`; reference data with `python manage.py seed_reference`.
- Tests on Postgres create a temporary `test_<db>` database; over a remote connection the suite is slow, so CI should use a local Postgres service container instead.
- Development-only records (`seed_dev_catalog`) must not be loaded on a production database.

## Services
| Service | Where | Notes |
|---|---|---|
| Web (Next.js) | Vercel Hobby (its own team) | env `API_URL` = public API origin; pages cached, see HOSTING.md |
| API (Django) | Render free web service (`render.yaml`) | see "API on Render" below |
| Scheduled jobs | GitHub Actions (`scheduled-tasks.yml`) | see "Scheduler" below |
| Workers / Redis | same host | Phase 10 |

## Production checklist (partial)
- `DEBUG=false` (enables secure cookies, HTTPS redirect, HSTS), real `SECRET_KEY`
- `SHOW_DEVELOPMENT_DATA=false`
- Create a superuser and the reviewer accounts through the admin
- Security env on the API project: `REQUIRE_STAFF_MFA` (default off: two-factor is optional), `MFA_ENCRYPTION_KEY` (a Fernet key; generate with `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`; losing it means staff must re-enrol), `LOGIN_MAX_FAILURES`, `LOGIN_LOCK_SECONDS`, `WEB_PROXY_SECRET` (same value on the web project)
- Optional: `SENTRY_DSN` (error monitoring), `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` (web push; `python manage.py generate_vapid_keys`; keep the private key secret and never change the public key once users have subscribed)
- Search uses `pg_trgm` on Postgres: migration `pharma/0002` runs `CREATE EXTENSION pg_trgm` (Neon allows it)

## API on Render
Defined in `render.yaml` (repo root): free web service, region `ohio` (next to Neon), Root Directory `api`, served by gunicorn. Why it is not on Vercel, the budget and the one-time setup are in [HOSTING.md](HOSTING.md).
1. Render → New → Blueprint → this repository; fill in the secrets it asks for.
2. Env vars set by the Blueprint: `DEBUG=false`, `CACHE_URL=dbcache://django_cache`, `SHOW_DEVELOPMENT_DATA=false`, `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS=https://vetsphere.xyz`. Entered in the dashboard: `SECRET_KEY`, `DATABASE_URL` (Neon pooled), `ALLOWED_HOSTS=<api-host>`, `WEB_PROXY_SECRET` (identical on the web project), `MFA_ENCRYPTION_KEY`, VAPID keys.
3. Pushes to `main` that touch `api/` deploy after CI passes. The build runs `collectstatic`, `migrate`, `createcachetable`, `bootstrap_public_data` and `backfill_sources` (the free plan has no pre-deploy step); if a migration fails the build fails and the running version stays live. One-off, from a machine with the same env: `python manage.py seed_reference`, `python manage.py createsuperuser`.
4. `SHOW_UNVERIFIED_IMPORTS` defaults to **false**: imported records stay hidden until a source's first batch is approved and they become *official listings* (see `PUBLICATION_TIERS.md`).
   Advertising stays off unless `ADS_ENABLED=true` on the web project. Large first imports (UK VMD) run from a trusted machine or the `data-sync.yml` workflow.
5. On the web project set `API_URL=https://<api-host>`.
- The free service sleeps after about 15 minutes without traffic and takes about a minute to wake. Cached pages hide this; the first sign-in or search after a quiet period is slow.
- `requirements.txt` is runtime only; tests/lint use `requirements-dev.txt`.
- Throttling uses the shared DB cache (`CACHE_URL`), so limits hold across gunicorn workers.
- Local test runs over Neon can collide with a leftover `test_<db>`; run tests with `DATABASE_URL=sqlite:///...` or a local Postgres.
- `api/vercel.json` and `[tool.vercel]` in `pyproject.toml` are left from the Vercel setup and have no crons; nothing uses them once the old Vercel API project is removed.

## Web on Vercel
Project Root Directory = `web`. Env vars: `API_URL` (server-side proxy target and data fetching), `WEB_PROXY_SECRET` (server-side only, identical to the API's; lets the API trust the client IP the web proxy forwards), `NEXT_PUBLIC_API_URL` (only for the Django-admin link in the review panel), `NEXT_PUBLIC_SITE_URL` (canonical origin for sitemap/robots; defaults to the official https://vetsphere.xyz). Deploy the API first so the proxy target exists. Public pages are prerendered from the API at build time: `npm run build` first wakes the API (`scripts/wake-api.mjs`); CI uses `npm run build:mock`. Keep this project on a Vercel team with no other project (HOSTING.md).

## Optional AI assistant
Set `ANTHROPIC_API_KEY` (and optionally `ASSISTANT_MODEL`) on the API project to switch on `/ask`. Without a key the page lists matching reviewed records and says the assistant is off. Each question costs API tokens; the per-user limit is 20 per hour (`REST_FRAMEWORK` rate `assistant`). Review `AssistantLog` in the Django admin regularly.

## Password reset email (optional)
"Forgot password?" stays hidden until the API can send email. Set these on the API project, then redeploy:
`EMAIL_HOST`, `EMAIL_PORT` (587), `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS` (true), `DEFAULT_FROM_EMAIL` (for example `VetSphere <no-reply@vetsphere.xyz>`), and optionally `WEB_ORIGIN` (default `https://vetsphere.xyz`; links in emails always use it, never the request's Host). Any SMTP provider works (Resend, Brevo, Postmark, Amazon SES); verify the sending domain with the provider (SPF/DKIM DNS records) or mail lands in spam. Links expire after 1 hour and work once; requests are limited to 5 per hour per IP. Locally, `PASSWORD_RESET_CONSOLE=true` prints the email in the API log instead of sending it.

## Region
The API runs in Render `ohio` and the database is Neon `aws-us-east-2` (Ohio): a few milliseconds apart, which is the right pairing. Moving only the API nearer South Asia would put an ocean between every query and the database. Public pages are cached at Vercel's CDN edge, which already serves visitors from nearby.

## Scheduler
`.github/workflows/scheduled-tasks.yml` runs the daily tasks (`link-check`, `feeds`, `data-sources`, `universities-sync`, `review-pipeline`, `staff-digest`) with `manage.py run_task` directly against the database. It needs the repository secrets `DATABASE_URL` and `SECRET_KEY` (plus the VAPID keys for the digest's push) and the repository variable `SCHEDULED_TASKS_ENABLED=true`. The `/api/v1/cron/<task>/` endpoint still exists for manual calls with `CRON_SECRET`; nothing calls it on a schedule.

## Moving the Django admin
Set `ADMIN_URL=your-path/` on the API project (must end with `/`). The review panel gets the path from the staff API, so it is never placed in the public JavaScript bundle. This only reduces probing; access is still protected by login and roles.

## Time limits (kept from the 30 s Vercel function cap)
- Link checks probe at most 25 sources per run, 5 s per request, and stop starting new probes after 12 s; feed runs use the same budget. The rest is picked up by the next run (never-checked first, then least recently checked).
- CSV imports stage a whole file with a fixed number of queries; approving is done 50 rows per click ("Approve the next 50 clean pending rows") so each request finishes in time.
- Set the same random `WEB_PROXY_SECRET` on **both** projects (see SECURITY.md) so per-IP throttling sees real client addresses.
