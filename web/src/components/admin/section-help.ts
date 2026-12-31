import type { SectionKey } from "./nav";

/** What each admin section is for, shown behind the (?) beside its title. */
export const SECTION_HELP: Record<SectionKey, string> = {
  overview:
    "Counts of everything that waits for a person. Factual product records publish themselves; doses, withdrawal times and safety notes wait for a veterinarian.",
  notifications:
    "Turn on alerts on this phone or computer, and see who receives the daily summary.",
  pipeline:
    "Every record between import and publishing. Filter, tick records or take a whole filter, then use Bulk actions to publish, send back or retire them together.",
  queue:
    "Records waiting for a decision. Open one to compare it with its source, or tick several and change their status together.",
  listings:
    "Jobs and scholarships sent in by visitors. Approve one to show it on the site. Listings sent back by user reports also appear here.",
  prices:
    "Prices sent in by signed-in visitors from a product page. Approve one to show it there. It stays empty until somebody submits a price.",
  reports: "Problems students reported in exam questions.",
  imports:
    "Upload a product list as a CSV file and check it row by row. The official lists in the Source registry import themselves and do not need this page.",
  sources:
    "The official lists VetSphere reads. After you accept a publisher's terms and turn import on, the daily job checks its records and publishes the ones that pass. Register a source only to add a new list: official APIs, feeds, permitted files, partner feeds or manual uploads. Nothing on this page is shown to the public.",
  coverage:
    "“Kept out of Google” is VetSphere's own rule, not Google's: a country with very few records looks like an empty site and can hurt the ranking of every page. A country is offered to Google once enough official registrations or applications are published. Applications always say they are not approved.",
  misses:
    "Words visitors searched for and did not find. Link a word to the right drug and the next search finds it, import data for the rest, or mark it done; a new failed search reopens it. Only the words and a counter are stored, nothing about who searched. Empty is good.",
  newsroom:
    "Collects jobs, scholarships, events and study links from approved websites once a day and writes short posts with AI. It needs an AI key to run.",
  automation:
    "The daily jobs: checking links, reading feeds, updating official lists, publishing and reminders. Each run is listed with its result. They run every morning on their own; run one by hand only if you need it now.",
  ai: "The AI services the site may use, their keys and what they cost. Without a key the AI features stay off and everything else works. AI only assists: its drafts and suggestions stay unpublished, and doses, treatments and regulatory claims always go to a qualified reviewer. Costs are estimates from token counts, not invoices.",
  content: "Articles and their topics.",
  schedules:
    "Vaccination and deworming schedules people can start from My records. Each needs a source and approval in the Review queue by a veterinarian other than its author. Editing an approved one sends it back for approval.",
  market:
    "Stores and clinics that added themselves, the brands they sell, partner offers and currency rates. Approve a store to make it public.",
  catalogs:
    "Rotating 3D models of products, such as a bottle or an instrument (GLB file). Add a guide model yourself here, no supplier needed. Suppliers can also apply on the public page and send their own. Approve a model to show it.",
  errors:
    "Errors that happened in visitors' browsers, grouped by cause. Emails, tokens and query strings are removed before anything is stored. Ones not seen for 14 days close themselves, and a resolved error reopens if it comes back.",
  audit: "Who changed what, and when.",
};
