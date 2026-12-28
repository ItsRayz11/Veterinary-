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
  /** The reader's own words about it. */
  mine?: string;
}

export const SAVED_KEY = "vetsphere-saved";
export const MAX_SAVED = 200;
export const RECENT_KEY = "vetsphere-recent";
export const MAX_RECENT = 12;
export const MAX_NOTE = 1000;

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
        (x.note === undefined || typeof x.note === "string") &&
        (x.mine === undefined || typeof x.mine === "string");
      if (!ok || seen.has(savedHref(x))) return false;
      seen.add(savedHref(x));
      return true;
    })
    .slice(0, MAX_SAVED);
}

/**
 * Adds the item at the top, or takes it off when it is already there. A full list makes room by
 * dropping its oldest item without a note, so the reader's own words are not lost silently.
 */
export function toggled(items: SavedItem[], item: SavedItem): SavedItem[] {
  const rest = items.filter((i) => savedHref(i) !== savedHref(item));
  if (rest.length < items.length) return rest;
  if (rest.length >= MAX_SAVED) {
    const plain = rest.findLastIndex((i) => !i.mine);
    rest.splice(plain === -1 ? rest.length - 1 : plain, 1);
  }
  return [item, ...rest];
}

/** The list with the reader's note on one item replaced; an empty note is dropped. */
export function noted(items: SavedItem[], item: SavedItem, text: string): SavedItem[] {
  const mine = text.trim().slice(0, MAX_NOTE);
  return items.map((i) =>
    savedHref(i) === savedHref(item) ? { ...i, mine: mine || undefined } : i,
  );
}

/** The opened page at the top, once, without growing past the limit. */
export function visitedFirst(items: SavedItem[], item: SavedItem): SavedItem[] {
  return [item, ...items.filter((i) => savedHref(i) !== savedHref(item))].slice(0, MAX_RECENT);
}

const listeners = new Set<() => void>();

function write(key: string, items: SavedItem[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    return false; // private mode, or storage full
  }
  listeners.forEach((fn) => fn());
  return true;
}

/** The same array until the stored text changes, as useSyncExternalStore requires. */
function snapshotOf(key: string): () => SavedItem[] {
  let cache: { raw: string | null; items: SavedItem[] } = { raw: null, items: [] };
  return () => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      // storage is blocked in this browser
    }
    if (raw !== cache.raw) cache = { raw, items: parseSaved(raw) };
    return cache.items;
  };
}

export const savedSnapshot = snapshotOf(SAVED_KEY);
export const recentSnapshot = snapshotOf(RECENT_KEY);

export const setNote = (item: SavedItem, text: string) =>
  write(SAVED_KEY, noted(savedSnapshot(), item, text));
export const addRecent = (item: SavedItem) =>
  write(RECENT_KEY, visitedFirst(recentSnapshot(), item));
export const clearRecent = () => write(RECENT_KEY, []);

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
  const mine = before.find((i) => savedHref(i) === savedHref(item))?.mine;
  if (mine && !window.confirm(`Remove ${item.name} and your note on it?`)) return true;
  if (!write(SAVED_KEY, next)) return false;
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
