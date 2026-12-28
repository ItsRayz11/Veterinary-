/* VetSphere service worker.
 *
 * Purpose: make public reference pages and the calculators usable offline and repeat visits fast.
 * Never cached: the API (/api/), accounts, admin, exams, the assistant and auth pages, so private
 * or fast-changing data is always fetched fresh from the network.
 */
const VERSION = "v1";
// "vetref-" (the old working name) stays as the cache prefix so cleanup still finds old caches.
const STATIC_CACHE = `vetref-static-${VERSION}`;
const PAGE_CACHE = `vetref-pages-${VERSION}`;
// Pages of medicines the reader saved: never trimmed, removed only when they unsave them.
const SAVED_CACHE = `vetref-saved-${VERSION}`;
const OFFLINE_URL = "/offline";
const MAX_PAGES = 150;
const REFRESH_MS = 24 * 60 * 60 * 1000; // a visited page is copied again at most once a day
const NAV_TIMEOUT_MS = 4000;

// Public, read-only content that is safe to keep for offline use.
const CACHEABLE_PAGES = [
  /^\/$/,
  /^\/calculators(\/|$)/,
  /^\/drugs\//,
  /^\/products\//,
  /^\/companies\//,
  /^\/species(\/|$)/,
  /^\/classes(\/|$)/,
  /^\/countries(\/|$)/,
  /^\/interactions$/,
  /^\/indications(\/|$)/,
  /^\/saved$/,
  /^\/study\/(lessons|books|abbreviations)(\/|$)/,
  /^\/offline$/,
];
const NEVER_CACHE = [
  /^\/api\//,
  /^\/admin/,
  /^\/account/,
  /^\/settings/,
  /^\/login/,
  /^\/register/,
  /^\/(forgot|reset)-password/, // reset links carry a one-time token
  /^\/ask/,
  /^\/study\/exams\//,
  /^\/study\/flashcards/,
  /^\/(jobs|scholarships)\/new/,
];

// Opened by a link inside the site, these are worth a copy of their own.
const MEDICINE_PAGE = /^\/(drugs|products|indications)\/[^/]+$/;
// Always ready offline, so never trimmed to make room.
const CORE_PAGE = /^\/(offline$|saved$|calculators(\/|$))/;

const allowedPage = (path) =>
  !NEVER_CACHE.some((r) => r.test(path)) && CACHEABLE_PAGES.some((r) => r.test(path));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGE_CACHE)
      .then((c) => c.add(OFFLINE_URL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (k) =>
                k.startsWith("vetref-") && ![STATIC_CACHE, PAGE_CACHE, SAVED_CACHE].includes(k),
            )
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function trimPages() {
  const cache = await caches.open(PAGE_CACHE);
  const keys = (await cache.keys()).filter((k) => !CORE_PAGE.test(new URL(k.url).pathname));
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) await cache.delete(k);
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function networkFirstPage(request) {
  const url = new URL(request.url);
  const cache = await caches.open(PAGE_CACHE);
  const saved = await caches.open(SAVED_CACHE);
  const savedCopy = await saved.match(request);
  const cached = (await cache.match(request)) || savedCopy;
  // Always try the network; a good response refreshes the saved copy even when it arrives late.
  const network = fetch(request).then((res) => {
    if (res.ok && res.type === "basic" && allowedPage(url.pathname)) {
      cache.put(request, res.clone());
      if (savedCopy) saved.put(request, res.clone());
      trimPages();
    }
    return res;
  });
  network.catch(() => {}); // a late failure after we already answered must not be unhandled
  try {
    // With a saved copy, do not keep the user waiting on a slow network. With none, wait for the
    // network exactly as the browser would: a slow connection is not the same as being offline.
    const res = cached ? await withTimeout(network, NAV_TIMEOUT_MS) : await network;
    // A server error (outage, bad deploy) is worse than a slightly old saved copy.
    return cached && res.status >= 500 ? cached : res;
  } catch {
    return cached || (await cache.match(OFFLINE_URL)) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER_CACHE.some((r) => r.test(url.pathname))) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
  }
});

/** Copies a page and the scripts and styles it needs, so it opens and works offline. */
async function copyPage(path, cacheNames) {
  try {
    const res = await fetch(path, { credentials: "same-origin" });
    if (!res.ok) return;
    const html = await res.clone().text();
    for (const name of cacheNames) await (await caches.open(name)).put(path, res.clone());
    const assets = await caches.open(STATIC_CACHE);
    const chunks = new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || []);
    await Promise.all(
      [...chunks].map(async (asset) => {
        if (await assets.match(asset)) return;
        const r = await fetch(asset);
        if (r.ok) await assets.put(asset, r);
      }),
    );
  } catch {
    /* offline or blocked: skip, it will be cached on a normal visit */
  }
}

const isRecent = (res) => Date.now() - Date.parse(res.headers.get("date") || "") < REFRESH_MS;

async function visited(path) {
  if (!MEDICINE_PAGE.test(path)) return;
  const [page, saved] = await Promise.all(
    [PAGE_CACHE, SAVED_CACHE].map(async (name) => (await caches.open(name)).match(path)),
  );
  if (page && isRecent(page) && (!saved || isRecent(saved))) return;
  await copyPage(path, saved ? [PAGE_CACHE, SAVED_CACHE] : [PAGE_CACHE]);
  await trimPages();
}

const TASKS = {
  // Public URLs to keep ready for offline use (the calculators).
  PRECACHE: (path) => copyPage(path, [PAGE_CACHE]),
  // A medicine page opened by a link inside the site.
  VISITED: visited,
  // The reader saved or unsaved a medicine.
  KEEP: (path) => copyPage(path, [SAVED_CACHE]),
  FORGET: async (path) => (await caches.open(SAVED_CACHE)).delete(path),
};

self.addEventListener("message", (event) => {
  const { type, urls } = event.data || {};
  if (!Object.hasOwn(TASKS, type) || !Array.isArray(urls)) return;
  event.waitUntil(
    (async () => {
      for (const path of urls) {
        if (typeof path === "string" && path.startsWith("/") && allowedPage(path))
          await TASKS[type](path);
      }
    })(),
  );
});

// Web push: show the notice and open the page it points to. Payload is title/body/url only.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    /* not JSON: fall back to a generic notice */
  }
  const title = typeof data.title === "string" ? data.title.slice(0, 80) : "VetSphere";
  const body = typeof data.body === "string" ? data.body.slice(0, 160) : "";
  const url = typeof data.url === "string" && /^\/(?!\/)/.test(data.url) ? data.url : "/";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (w.url === target && "focus" in w) return w.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});
