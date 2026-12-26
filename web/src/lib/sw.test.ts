import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Listener = (event: Record<string, unknown>) => void;

/** Runs public/sw.js against an in-memory Cache API and a scriptable network. */
function loadWorker() {
  const listeners: Record<string, Listener> = {};
  const stores = new Map<string, Map<string, Response>>();
  const fetched: string[] = [];
  const network = {
    online: true,
    delay: 0,
    status: 200,
    date: "",
    pages: {} as Record<string, string>,
  };

  const key = (r: Request | string) =>
    typeof r === "string" ? new URL(r, "https://site.test").href : r.url;
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const s = stores.get(name)!;
      return {
        match: async (r: Request | string) => s.get(key(r))?.clone(),
        put: async (r: Request | string, res: Response) => void s.set(key(r), res),
        add: async (r: string) => void s.set(key(r), new Response("cached " + r)),
        delete: async (r: Request | string) => s.delete(key(r)),
        keys: async () => [...s.keys()].map((u) => new Request(u)),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
  };
  const fakeFetch = async (input: Request | string) => {
    const url = key(input);
    fetched.push(new URL(url).pathname);
    if (network.delay) await new Promise((r) => setTimeout(r, network.delay));
    if (!network.online) throw new TypeError("offline");
    const path = new URL(url).pathname;
    const body = network.pages[path] ?? `network ${path}`;
    const res = new Response(body, {
      status: network.status,
      headers: network.date ? { date: network.date } : {},
    });
    Object.defineProperty(res, "type", { value: "basic" });
    return res;
  };

  const self = {
    location: { origin: "https://site.test" },
    addEventListener: (type: string, fn: Listener) => void (listeners[type] = fn),
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  // Shorten the navigation timeout so slow-network behaviour can be tested quickly.
  const source = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8").replace(
    "const NAV_TIMEOUT_MS = 4000;",
    "const NAV_TIMEOUT_MS = 50;",
  );
  vm.runInNewContext(source, {
    self,
    caches,
    fetch: fakeFetch,
    Response,
    Request,
    URL,
    Promise,
    setTimeout,
    clearTimeout,
    Set,
    Array,
    Error,
  });

  /** Dispatch a fetch event; returns the response, or null when the worker did not intercept. */
  async function request(
    path: string,
    mode: "navigate" | "same-origin" = "navigate",
    method = "GET",
  ) {
    let handled: Promise<Response> | null = null;
    const req = new Request(new URL(path, "https://site.test"), { method });
    Object.defineProperty(req, "mode", { value: mode });
    listeners.fetch({ request: req, respondWith: (p: Promise<Response>) => (handled = p) });
    return handled ? await (handled as Promise<Response>) : null;
  }
  async function send(type: string, data?: unknown) {
    let waited: Promise<unknown> = Promise.resolve();
    listeners[type]({ data, waitUntil: (p: Promise<unknown>) => (waited = p) });
    await waited;
  }
  return { request, send, network, stores, fetched };
}

describe("service worker", () => {
  let sw: ReturnType<typeof loadWorker>;
  beforeEach(async () => {
    sw = loadWorker();
    await sw.send("install");
  });

  it.each([
    "/api/v1/auth/me",
    "/api/v1/auth/session",
    "/admin-panel",
    "/admin/login/",
    "/account",
    "/settings",
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password?uid=MQ&token=abc",
    "/ask",
    "/study/exams/12",
    "/study/flashcards",
    "/jobs/new",
  ])("never touches %s", async (path) => {
    expect(await sw.request(path)).toBeNull();
  });

  it("does not intercept non-GET requests or cross-origin URLs", async () => {
    expect(await sw.request("/calculators", "navigate", "POST")).toBeNull();
    expect(await sw.request("https://elsewhere.test/x")).toBeNull();
  });

  it("caches public pages and serves them when the network is down", async () => {
    sw.network.pages["/drugs/enrofloxacin"] = "fresh drug page";
    const online = await sw.request("/drugs/enrofloxacin");
    expect(await online!.text()).toBe("fresh drug page");
    sw.network.online = false;
    const offline = await sw.request("/drugs/enrofloxacin");
    expect(await offline!.text()).toBe("fresh drug page");
  });

  it("falls back to the offline page for pages it never saw, and never caches private ones", async () => {
    sw.network.online = false;
    const res = await sw.request("/species/dog");
    expect(await res!.text()).toBe("cached /offline");
    sw.network.online = true;
    await sw.request("/study/exams/3"); // not intercepted
    const pages = sw.stores.get("vetref-pages-v1")!;
    expect([...pages.keys()].some((k) => k.includes("/study/exams"))).toBe(false);
  });

  it("serves static assets cache-first", async () => {
    await sw.request("/_next/static/chunks/a.js", "same-origin");
    sw.fetched.length = 0;
    const again = await sw.request("/_next/static/chunks/a.js", "same-origin");
    expect(await again!.text()).toBe("network /_next/static/chunks/a.js");
    expect(sw.fetched).toEqual([]); // second read never hit the network
  });

  it("precaches calculators and their chunks but ignores private or invalid paths", async () => {
    sw.network.pages["/calculators/dilution"] =
      '<script src="/_next/static/chunks/calc.js"></script>';
    await sw.send("message", {
      type: "PRECACHE",
      urls: ["/calculators/dilution", "/account", "https://evil.test/", "no-slash", 5],
    });
    expect(sw.fetched).toContain("/calculators/dilution");
    expect(sw.fetched).toContain("/_next/static/chunks/calc.js");
    expect(sw.fetched).not.toContain("/account");
    expect(sw.fetched.some((p) => p.includes("evil"))).toBe(false);
    sw.network.online = false;
    const res = await sw.request("/calculators/dilution");
    expect(await res!.text()).toContain("calc.js");
  });

  it("waits for a slow network when nothing is saved (slow is not offline)", async () => {
    sw.network.delay = 200; // longer than the 50 ms test timeout
    sw.network.pages["/species/cat"] = "slow but real page";
    const res = await sw.request("/species/cat");
    expect(await res!.text()).toBe("slow but real page");
  });

  // Fake timers make this deterministic: it no longer depends on how fast the machine is. The worker
  // is loaded after the fake clock is installed so its setTimeout is the fake one.
  describe("with a controlled clock", () => {
    afterEach(() => vi.useRealTimers());

    it("serves the saved copy when the network is slow, and refreshes it afterwards", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }); // not setImmediate: reading a Response body needs it
      const slow = loadWorker();
      await slow.send("install");
      slow.network.pages["/drugs/x"] = "old copy";
      await (await slow.request("/drugs/x"))!.text(); // saved

      slow.network.pages["/drugs/x"] = "new copy";
      slow.network.delay = 200; // the test build of the worker gives up waiting after 50 ms
      const pending = slow.request("/drugs/x");
      // Let the worker reach its two timers (its 50 ms timeout and the 200 ms network) without
      // moving the clock, so the order below cannot depend on how fast the machine is.
      for (let i = 0; i < 50 && vi.getTimerCount() < 2; i++) await Promise.resolve();
      expect(vi.getTimerCount()).toBe(2);
      await vi.advanceTimersByTimeAsync(50); // only the worker's own timeout has elapsed
      const res = await pending;
      // Answered from the saved copy while the 200 ms network call is still outstanding.
      expect(await res!.text()).toBe("old copy");

      await vi.advanceTimersByTimeAsync(200); // the late response lands and refreshes the cache
      slow.network.delay = 0; // offline fails at once (the fake clock is not advanced again)
      slow.network.online = false;
      expect(await (await slow.request("/drugs/x"))!.text()).toBe("new copy");
    });
  });

  it("prefers the saved copy over a 5xx from the server", async () => {
    sw.network.pages["/drugs/y"] = "good copy";
    await (await sw.request("/drugs/y"))!.text(); // saved
    sw.network.status = 503;
    sw.network.pages["/drugs/y"] = "Service Unavailable";
    expect(await (await sw.request("/drugs/y"))!.text()).toBe("good copy");
  });

  it("shows the server error when nothing is saved, and never saves error pages", async () => {
    sw.network.status = 502;
    sw.network.pages["/species/horse"] = "Bad gateway";
    const res = await sw.request("/species/horse");
    expect(res!.status).toBe(502);
    sw.network.status = 200;
    sw.network.online = false;
    const later = await sw.request("/species/horse");
    expect(await later!.text()).toBe("cached /offline"); // the error page was not cached
  });

  it("copies a medicine page opened inside the site, at most once a day", async () => {
    const open = () => sw.send("message", { type: "VISITED", urls: ["/drugs/a"] });
    sw.network.date = new Date().toUTCString();
    await open();
    await open();
    expect(sw.fetched.filter((p) => p === "/drugs/a")).toHaveLength(1);
    sw.network.online = false;
    expect(await (await sw.request("/drugs/a"))!.text()).toBe("network /drugs/a");

    const stale = loadWorker();
    stale.network.date = new Date(Date.now() - 2 * 86_400_000).toUTCString();
    await stale.send("message", { type: "VISITED", urls: ["/drugs/a"] });
    await stale.send("message", { type: "VISITED", urls: ["/drugs/a"] });
    expect(stale.fetched).toHaveLength(2);
  });

  it("only copies medicine pages when told about a visit", async () => {
    await sw.send("message", { type: "VISITED", urls: ["/species/dog", "/account", "/drugs/a/b"] });
    expect(sw.fetched).toEqual([]);
  });

  it("keeps saved medicines when old pages are trimmed, until they are unsaved", async () => {
    await sw.send("message", { type: "PRECACHE", urls: ["/calculators"] });
    await sw.send("message", { type: "KEEP", urls: ["/drugs/kept"] });
    for (let i = 0; i < 160; i++) await sw.request(`/products/p-${i}`);
    const pages = sw.stores.get("vetref-pages-v1")!;
    // Trimming runs just after the answer. 150 visited pages, /calculators and /offline stay.
    await vi.waitFor(() => expect(pages.size).toBe(152));
    sw.network.online = false;
    expect(await (await sw.request("/calculators"))!.text()).toBe("network /calculators");
    expect(await (await sw.request("/drugs/kept"))!.text()).toBe("network /drugs/kept");
    expect(await (await sw.request("/products/p-0"))!.text()).toBe("cached /offline");
    await sw.send("message", { type: "FORGET", urls: ["/drugs/kept"] });
    expect(await (await sw.request("/drugs/kept"))!.text()).toBe("cached /offline");
  });

  it("updates the saved copy whenever the page loads again", async () => {
    sw.network.pages["/drugs/kept"] = "old";
    await sw.send("message", { type: "KEEP", urls: ["/drugs/kept"] });
    sw.network.pages["/drugs/kept"] = "new";
    await (await sw.request("/drugs/kept"))!.text();
    const saved = sw.stores.get("vetref-saved-v1")!;
    expect(await [...saved.values()][0].clone().text()).toBe("new");
  });

  it("ignores malformed messages", async () => {
    await sw.send("message", { type: "OTHER" });
    await sw.send("message", { type: "toString", urls: ["/calculators"] });
    await sw.send("message", undefined);
    await sw.send("message", { type: "PRECACHE", urls: "nope" });
  });
});
