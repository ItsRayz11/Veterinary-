# Newsroom

Collects news, jobs and scholarships from registered websites once a day and publishes the low-risk
ones without a person. Code: `api/apps/newsroom`. Schedule: `.github/workflows/newsroom.yml`.
Everything it does is visible in the admin panel under **Newsroom**.

## Steps
| Step | Who | What happens |
|---|---|---|
| Watch | code | Opens each website's list page or feed, only where robots.txt allows it. A website's first visit takes its three newest links; older ones are remembered and never used. Later visits take up to six new links. |
| Read | code | Keeps the page text. Pages without animal-health or livestock words are dropped before any AI cost. PDFs and scans are used by title only. |
| Sort | Claude | Type, relevance, deadline, clinical or not. |
| List | code | Jobs, scholarships, books and past papers become listings. A deadline, city or employer is shown only if those words are on the page; a date that could be read two ways (03/04/2027) shows no deadline. Pages asking for a payment are refused. |
| Write | Claude | One article from one page, or up to three pages on the same story, in its own words. |
| Check | code | Every quoted proof and every number must be on the source page; long copied passages and stock phrases are refused. |
| Fact check | Claude | A separate call compares the draft with the pages. One rewrite is allowed, then the draft is rejected. |
| Publish | code | Adds an openly licensed Wikimedia Commons photo with its credit when one fits, and links every source. A source that does not answer on https is skipped. |
| Recheck | code | Reopens the sources of live items. Gone (404/410) on two checks in a row: taken down. |

The AI has no tools and cannot open links, so text on a website can at most produce a bad draft,
which the checks then have to accept.

## What may go live without a person
Jobs, scholarships, admissions, events, news, and links to books and past papers. Clinical topics
are written but held until a vet approves them under **Articles & topics**
([CLINICAL_GOVERNANCE.md](CLINICAL_GOVERNANCE.md)). An item counts as clinical when the sorter, the
fact checker **or** a fixed word list says so.

What staff do elsewhere in the panel (publish, unpublish, reject) is copied back to the
newsroom item, so its status there always matches the site. A listing stops being labelled
"automatic" once a person has decided on it.

## Switching it on
1. GitHub > Settings > Secrets: `DATABASE_URL` (the database the live site uses), `SECRET_KEY`,
   `ANTHROPIC_API_KEY`. Claude Opus 5.6 needs an API organisation with 30-day data retention.
2. GitHub > Settings > Variables: `NEWSROOM_ENABLED` = `true`.
3. Admin panel > Newsroom > Settings: tick "Collect and publish automatically", set a budget.
4. Actions > Newsroom > Run workflow, or wait for the daily run (01:40 UTC).

## Cost
The monthly budget is a hard stop: each call is reserved at its highest possible price first. The
actual cost of every call is recorded and shown in the panel. Also set a spend limit in the Claude
Console, which is independent of this code.

## Adding a country
Create `apps/newsroom/data/<ISO2>.json` in the same form as `PK.json` and test it with
`python manage.py seed_newsroom <ISO2> --check` (opens every website, saves nothing). The daily job
registers it. Single websites can be added in the panel. Pause a finished country there too:
nothing from a paused website is written or published. An address corrected in the panel is kept; the
daily registration does not add the old one again.

## When something breaks
Each run stops asking Claude after 44 minutes and continues the next day, so the rechecks always run
and the job stays inside its 58-minute limit. One website or page that fails never stops the others.

The panel's Status view lists what needs a person: missing key, used-up budget, failing API calls,
websites that failed three days running. A failed run also fails the GitHub job, which emails the
repository owner. "Try again" requeues an item; "Take down" hides a page and keeps its record.
