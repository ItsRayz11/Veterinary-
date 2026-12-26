/**
 * Medicines a reader saved, kept in this browser only: no account and no server request. The
 * service worker keeps a copy of each saved page, so the list also works without a connection.
 */
export type SavedKind = "drugs" | "products";

export interface SavedItem {
  kind: SavedKind;
  slug: string;
  name: string;
  /** One short line under the name: the generic of a brand. */
  note?: string;
}

export const SAVED_KEY = "vetsphere-saved";
export const MAX_SAVED = 200;

export const savedHref = (i: Pick<SavedItem, "kind" | "slug">) => `/${i.kind}/${i.slug}`;

/** Storage can hold anything (an older version, another tab, a person): keep only sound entries. */
export function parseSaved(raw: string | null): SavedItem[] {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  return data
    .filter((x): x is SavedItem => {
      const ok =
        !!x &&
        (x.kind === "drugs" || x.kind === "products") &&
        typeof x.slug === "string" &&
        /^[\w-]+$/.test(x.slug) &&
        typeof x.name === "string" &&
        (x.note === undefined || typeof x.note === "string");
      if (!ok || seen.has(savedHref(x))) return false;
      seen.add(savedHref(x));
      return true;
    })
    .slice(0, MAX_SAVED);
}

/** Adds the item at the top, or takes it off when it is already there. */
export function toggled(items: SavedItem[], item: SavedItem): SavedItem[] {
  const rest = items.filter((i) => savedHref(i) !== savedHref(item));
  return rest.length < items.length ? rest : [item, ...rest].slice(0, MAX_SAVED);
}

const NONE: SavedItem[] = [];
let cache: { raw: string | null; items: SavedItem[] } = { raw: null, items: NONE };
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return localStorage.getItem(SAVED_KEY);
  } catch {
    return null; // storage is blocked in this browser
  }
}

/** The same array until the stored text changes, as useSyncExternalStore requires. */
export function savedSnapshot(): SavedItem[] {
  const raw = read();
  if (raw !== cache.raw) cache = { raw, items: parseSaved(raw) };
  return cache.items;
}

/** The server cannot know the list: null means "not known yet". */
export const savedOnServer = () => null;

export function subscribeSaved(fn: () => void): () => void {
  listeners.add(fn);
  window.addEventListener("storage", fn); // another tab changed the list
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}

/** False when the browser refused to store the list (private mode, storage full). */
export function toggleSaved(item: SavedItem): boolean {
  const before = savedSnapshot();
  const next = toggled(before, item);
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  const had = new Set(before.map(savedHref));
  const has = new Set(next.map(savedHref));
  tellWorker(
    "KEEP",
    [...has].filter((h) => !had.has(h)),
  );
  tellWorker(
    "FORGET",
    [...had].filter((h) => !has.has(h)),
  );
  listeners.forEach((fn) => fn());
  return true;
}

/** Asks the service worker to keep, drop or refresh page copies. Without one, nothing happens. */
export function tellWorker(type: "KEEP" | "FORGET" | "VISITED" | "PRECACHE", urls: string[]) {
  if (!urls.length || process.env.NODE_ENV !== "production") return;
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready
    .then((reg) => reg.active?.postMessage({ type, urls }))
    .catch(() => {}); // offline copies are an enhancement
}
