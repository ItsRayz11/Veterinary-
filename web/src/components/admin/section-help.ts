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
  listings: "Jobs and scholarships sent in by visitors. Approve one to show it on the site.",
  prices:
    "Prices sent in by signed-in visitors from a product page. Approve one to show it there. It stays empty until somebody submits a price.",
  reports: "Problems students reported in exam questions.",
  imports:
    "Upload a product list as a CSV file and check it row by row. The official lists for the UK, Canada and the USA import themselves and do not need this page.",
  sources:
    "The official lists VetSphere reads. After you accept a publisher's terms and turn import on, the daily job checks its records and publishes the ones that pass. Register a source only to add a new list.",
  coverage:
    "“Kept out of Google” means people can open the country's pages here, but search engines are asked not to list them until the country has enough official registrations. Pakistan has published applications, not registrations, so it stays out for now.",
  misses:
    "Words visitors searched for and did not find. Link a word to the right drug and the next search finds it. Empty is good.",
  newsroom:
    "Collects jobs, scholarships, events and study links from approved websites once a day and writes short posts with AI. It needs an AI key to run.",
  automation:
    "The daily jobs: checking links, reading feeds, updating official lists, publishing and reminders. Each run is listed with its result.",
  ai: "The AI services the site may use, their keys and what they cost. Without a key the AI features stay off and everything else works.",
  content: "Articles and their topics.",
  market: "Shops, their offers and currency rates used on product pages.",
  catalogs:
    "Rotating 3D models of products, such as a bottle or an instrument, uploaded by a supplier (GLB file). A supplier applies on the public 3D catalogs page, uploads a model, and you approve it here; then it appears on the site.",
  errors: "Errors that happened in visitors' browsers. Ones not seen for 14 days close themselves.",
  audit: "Who changed what, and when.",
};
