// Tiny stand-in for the Django API so the browser suite needs no database or live data.
// Synthetic fixtures only (names start with FIXTURE-): never real drug, product or regulatory data.
import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_API_PORT ?? 8100);
// Test-only behaviours, off by default: MOCK_API_FAIL=1 answers every data request with a 503, and
// MOCK_API_DELAY_MS adds latency, so error and slow-loading states can be exercised for real.
const FAIL = process.env.MOCK_API_FAIL === "1";
const DELAY_MS = Number(process.env.MOCK_API_DELAY_MS ?? 0);
const UNKNOWN_SLUG = /^\/api\/v1\/[a-z-]+\/missing-[a-z0-9-]+\/?$/;
const wokenAt = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "connection: close": the app's proxy otherwise reuses pooled keep-alive sockets that Node closes after
// 5 s idle, and the occasional reused-just-closed socket surfaces as a spurious 500 on /api/v1/*.
const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json", connection: "close" });
  res.end(JSON.stringify(body));
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://mock");
  if (url.pathname === "/health") return json(res, 200, { ok: true });
  if (req.method !== "GET")
    return json(res, 405, { detail: "Method not allowed (mock API is read-only)." });

  // Signed-out visitor: same as the real API (session answers 200 + null, /auth/me answers 403).
  if (url.pathname.startsWith("/api/v1/auth/session")) return json(res, 200, { user: null });
  // Same as an API with no email provider configured: reset is not offered.
  if (url.pathname.startsWith("/api/v1/auth/password-reset"))
    return json(res, 200, { available: false });
  if (url.pathname.startsWith("/api/v1/auth/me")) {
    return json(res, 403, { detail: "Authentication credentials were not provided." });
  }

  if (url.pathname.startsWith("/api/v1/search")) {
    const q = (url.searchParams.get("q") ?? "").trim();
    const empty = { generics: [], products: [], companies: [], did_you_mean: [] };
    if (q.length < 2 || q.toLowerCase().includes("nomatch")) return json(res, 200, empty);
    return json(res, 200, {
      ...empty,
      generics: [{ name: `FIXTURE-${q}`, slug: `fixture-${q.toLowerCase().replace(/\W+/g, "-")}` }],
    });
  }

  if (DELAY_MS) await sleep(DELAY_MS);
  if (FAIL) return json(res, 503, { detail: "Mock API is in failure mode." });
  // A record that does not exist: the real API answers JSON 404, which the app turns into notFound().
  if (UNKNOWN_SLUG.test(url.pathname)) return json(res, 404, { detail: "Not found." });

  // A sleeping free host: the record answers 503 for 3 s after it is first asked for, then exists.
  const asleep = /^\/api\/v1\/species\/(fixture-asleep-\w+)\/$/.exec(url.pathname);
  if (asleep) {
    if (!wokenAt.has(asleep[1])) wokenAt.set(asleep[1], Date.now() + 3000);
    if (Date.now() < wokenAt.get(asleep[1])) return json(res, 503, { detail: "Waking." });
    return json(res, 200, {
      slug: asleep[1],
      name: "FIXTURE-awake",
      is_food_producing: false,
      parent: null,
      children: [],
      generics: [],
      authorized_medicines: [],
    });
  }

  const kind = /^\/api\/v1\/species\/(fixture-kind-\d)\/$/.exec(url.pathname);
  if (kind)
    return json(res, 200, {
      slug: kind[1],
      name: kind[1].toUpperCase(),
      is_food_producing: false,
      parent: null,
      children: [],
      generics: [],
      authorized_medicines: [],
    });

  // Drug pages are cached, so search results preload them: answer with an empty but complete record.
  const generic = /^\/api\/v1\/generics\/(fixture-[a-z0-9-]+)\/?$/i.exec(url.pathname);
  if (generic)
    return json(res, 200, {
      name: generic[1].toUpperCase(),
      slug: generic[1],
      drug_class: null,
      description: "",
      mechanism: "",
      disclaimer: "",
      status: { code: "needs_verification", label: "Fixture", is_development_data: true },
      ...Object.fromEntries(
        ["synonyms", "ingredients", "sources", "doses", "notes", "brands"].map((k) => [k, []]),
      ),
    });

  // One country, so the Universities filter has something to tap (e2e/states.spec.ts).
  const country = { iso2: "PK", name: "Fixture country", currency: "PKR", regulator: "" };
  if (url.pathname === "/api/v1/countries/") return json(res, 200, [country]);
  if (/^\/api\/v1\/countries\/pk\/$/i.test(url.pathname))
    return json(res, 200, { ...country, product_count: 0, page: 1, pages: 1, products: [] });

  // Enough of each list for the home and study pages to show their real sections, not empty ones.
  const rows = {
    "/api/v1/species/": ["cattle", "sheep", "goat", "horse", "dog", "cat"].map((slug) => ({
      slug,
      name: `FIXTURE-${slug}`,
      parent: null,
    })),
    "/api/v1/drug-classes/": [9, 4].map((n) => ({
      slug: `fixture-class-${n}`,
      name: `FIXTURE-class-${n}`,
      parent: null,
      generic_count: n,
    })),
    "/api/v1/study/books/": [1, 2, 3, 4, 5].map((n) => ({
      title: `FIXTURE-book-${n}`,
      authors: "FIXTURE author",
      edition: "",
      isbn: "",
      subject: null,
      url: `https://example.org/book-${n}`,
      note: "FIXTURE note",
    })),
  }[url.pathname];
  if (rows) return json(res, 200, rows);
  // Their detail pages, which the links above preload.
  const species = /^\/api\/v1\/species\/(cattle|sheep|goat|horse|dog|cat)\/$/.exec(url.pathname);
  if (species)
    return json(res, 200, {
      slug: species[1],
      name: `FIXTURE-${species[1]}`,
      is_food_producing: false,
      parent: null,
      // Cattle has kinds to swipe and a table long enough to be shortened on a phone.
      children:
        species[1] === "cattle"
          ? [1, 2, 3, 4, 5, 6].map((n) => ({
              slug: `fixture-kind-${n}`,
              name: `FIXTURE-kind-${n}`,
            }))
          : [],
      generics: [],
      authorized_medicines:
        species[1] === "cattle"
          ? Array.from({ length: 15 }, (_, i) => ({
              slug: `fixture-medicine-${i + 1}`,
              name: `FIXTURE-medicine-${i + 1}`,
              drug_class: i ? "FIXTURE class" : null,
              authorizations: i + 1,
              in_force: i + 1,
              countries: ["PK"],
              unverified: false,
            }))
          : [],
    });
  const drugClass = /^\/api\/v1\/drug-classes\/(fixture-class-\d)\/$/.exec(url.pathname);
  if (drugClass)
    return json(res, 200, {
      slug: drugClass[1],
      name: drugClass[1].toUpperCase(),
      ancestors: [],
      children: [],
      generics: [],
    });

  // Endpoints that answer an object, not a bare list (public pages are prerendered from these at build).
  if (url.pathname === "/api/v1/articles/" || url.pathname === "/api/v1/catalogs-3d/")
    return json(res, 200, { count: 0, next: null, results: [] });
  if (url.pathname === "/api/v1/catalog-plans/") return json(res, 200, { results: [], note: "" });

  // Every other list endpoint the tested pages read renders its empty state.
  return json(res, 200, []);
}).listen(PORT, "127.0.0.1", () => console.log(`mock API on ${PORT}`));
