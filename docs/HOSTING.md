# Hosting on free plans

VetSphere runs on free plans only. This page says where each part runs, why, and how to keep each
account well inside its limits.

## What happened (December 2026)

The Vercel Hobby team was paused on 1 Dec 2026 for exceeding **Fluid Active CPU** (4 h a month). The
site had almost no visitors. The cause was the design, not the cron jobs:

- Every public page was `force-dynamic`, so each request (mostly crawlers) rendered the page again.
- Each render called the Django API, which also ran as Vercel functions; list pages could make up to
  40 API calls per view, and the sitemap several hundred.
- Starting Django on each cold start costs CPU.

The six daily crons used at most a few minutes of CPU a month (mostly waiting on the network, which
Active CPU does not count). The pause also took down another project on the same Vercel team.

## Where things run now

| Part | Host | Why it stays inside the free limits |
|---|---|---|
| Web (Next.js) | Vercel Hobby team shared with one other low-traffic project (owner's choice, Dec 2026); watch its Usage page | Public pages are cached (ISR) and rebuilt at most once an hour; crawlers get the cached copy, which costs no function CPU. |
| API (Django) | Render free web service (`render.yaml`), region `ohio` | Off Vercel. Sleeps after about 15 minutes idle and wakes in about a minute; with cached pages it is called rarely. |
| Daily jobs | GitHub Actions (`.github/workflows/scheduled-tasks.yml`) | Run the commands directly against the database; no host compute. |
| Newsroom (daily) | GitHub Actions (`.github/workflows/newsroom.yml`) | Its own job, so a slow website cannot delay the others ([NEWSROOM.md](NEWSROOM.md)). |
| Data import | GitHub Actions (`data-sync.yml`) | Unchanged. |
| Database | Neon (`aws-us-east-2`) | Unchanged; Render's `ohio` region is next to it. |

## How the web app keeps the API and Vercel quiet

- Index pages export `revalidate = 3600`; record pages (`/species/[slug]` and others) also export an
  empty `generateStaticParams`, so each is built on its first visit and then cached.
- `apiGet` caches every server-side API read for an hour (`API_REVALIDATE` in `web/src/lib/api.ts`).
  Search (`revalidate 0`) and the signed-in pages stay live.
- When the API cannot be reached, pages **throw** instead of rendering an empty page, so Next keeps
  serving the last good cached copy. Only a page never cached before shows the error screen.
- `/search` is disallowed in `robots.ts`, so crawlers do not run uncached searches.
- Pages still rendered per request: `/universities` (filter), `/countries/[iso2]`, `/drugs/[slug]`
  (both read search params), `/search`, `/reset-password`, `/study/exams/[id]`,
  `/calculators/dose-calculator`. Their API reads are still cached for an hour.
- Content edits appear on public pages within an hour.

## Builds

Public pages are prerendered from the API at build time:

- `npm run build` runs `scripts/wake-api.mjs` first (`prebuild`): it calls the API's health URL and
  waits up to 150 s for the sleeping Render service. If the API never answers, the build fails and
  the previous deployment stays live; no empty pages are published.
- CI and e2e use `npm run build:mock`, which builds against the synthetic mock API.

## Budget (check the current numbers on each provider's site before relying on them)

| Account | Limit that matters | Expected use |
|---|---|---|
| Vercel Hobby | 4 h Active CPU, 1M function invocations a month | One rebuild per page per hour at most, and only when that page is requested. Roughly: pages crawled per day × 30 × ~0.1 s CPU. 1,000 pages crawled daily ≈ 50 min a month. |
| Render free | 750 instance hours a month per workspace; 0.1 CPU, 512 MB | Runs only while it has had traffic in the last 15 minutes. Even always-on, one service uses 744 h; keep it the only free service in its workspace. |
| GitHub Actions | Free for public repositories; 2,000 minutes a month for private ones | About 2–3 minutes a day for the scheduled tasks. Reading the official labels adds about an hour once a month (`read-labels.yml`). |

GitHub turns off scheduled workflows in a public repository after 60 days without repository activity. If the scheduled tasks stop, re-enable the workflow in the Actions tab; the staff digest also reports tasks with no run for over 26 hours.

## Rules

- Offline copies cost requests, not CPU: a medicine page opened by a link inside the site is fetched once more
  for the device, at most once a day per browser, and it is the cached page. Saving a medicine costs one
  such request. The saved list itself never reaches a server.
- Do not add `force-dynamic` to a public page. If a page must render per request, say why in a comment
  and make sure its API reads are cached.
- A page nobody has opened since the last deploy needs the API. If it is asleep the visitor sees the
  error page, which reloads itself every 20 s, four times at most (`src/app/error.tsx`).
- The proxy answers `/auth/session` itself when there is no session cookie (`src/proxy.ts`), so signed-out
  visitors never wait for the API. A visitor's first tap, scroll or key press calls `/api/v1/health` once
  (at most every 10 minutes, `src/components/wake-api.tsx`) to start waking it. Loading a page does not.
- Do not add Vercel crons or keep-alive pings. Scheduled work goes in a GitHub workflow.
- The web project shares its Vercel team with one other project. Add no further projects there, and if either one's usage is projected above 50 % of a limit, move one of them to its own team.
- After each deploy that changes data fetching, check Vercel's Usage page after 1 and 7 days.
  If any limit is projected above 50 % for the month, fix the cause before it pauses.
- Turn on Vercel's bot protection (Firewall → Bot management) and Render's usage alerts if offered.

## One-time setup

1. **Render**: New → Blueprint → this repository. Render reads `render.yaml`. Fill in the secrets it
   asks for (`SECRET_KEY`, `DATABASE_URL`, `ALLOWED_HOSTS`, `WEB_PROXY_SECRET`, `MFA_ENCRYPTION_KEY`,
   VAPID keys) using the **same values** as the old Vercel API project. Optional ones (email, Sentry,
   `ANTHROPIC_API_KEY`, R2, `ADMIN_URL`) are added in the dashboard the same way.
2. Open `https://<service>.onrender.com/api/v1/health/` and check that it answers `{"status": "ok"}`.
3. **Vercel (web)**: in a Vercel team with no other project, import the repository with Root
   Directory `web`. Set `API_URL=https://<service>.onrender.com`, `WEB_PROXY_SECRET` (same as on
   Render) and the other web variables from `DEPLOYMENT.md`. Attach the `vetsphere.xyz` domain.
4. **GitHub**: add repository secrets `DATABASE_URL`, `SECRET_KEY` (and the VAPID keys for the staff
   digest), then set the repository variable `SCHEDULED_TASKS_ENABLED=true`. Start one manual run
   from the Actions tab to check it.
5. Disconnect any old Vercel project from the repository (its Settings > Git) so nothing runs there.

## Live setup notes (December 2026)

- The Render service was created in the dashboard, not from the Blueprint, so `render.yaml` is a reference
  only. Set these by hand in Render → Settings: Auto-Deploy "After CI checks pass" and a build filter on
  `api/**` and `render.yaml`. Without them every push to `main` rebuilds the API.
- The web project, the Render API and the GitHub secret `DATABASE_URL` (daily jobs and data sync) must all
  point at the same database. When the database changes, update all three.
- `SECRET_KEY`, `MFA_ENCRYPTION_KEY` and the VAPID keys were replaced in the move. Staff enrol MFA again
  at their next sign-in; recovery codes from before the move no longer work.
- The old Vercel projects (`veterinary-`, `veterinaryapi`) were disconnected from the repository on
  2026-12-28. The live one is `veterinary`, in another team. Commits from before that date keep their
  "Account is blocked" marks.
