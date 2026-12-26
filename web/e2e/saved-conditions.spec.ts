import type { Page } from "@playwright/test";
import { scan } from "./axe";
import { expect, test } from "./fixtures";
import { json, mockSearch } from "./helpers";

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

for (const width of [375, 1280]) {
  test(`a product page lists other brands and links to doses and safety @ ${width}px`, async ({
    page,
  }) => {
    await page.route("https://dailymed.nlm.nih.gov/**", (r) => r.abort());
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/products/fixture-plain");
    const others = page.getByRole("list", { name: "Other brands of FIXTUROL" });
    await expect(others.getByRole("listitem")).toHaveCount(2);
    await expect(others.getByRole("link", { name: "FIXTURE full" })).toHaveAttribute(
      "href",
      "/products/fixture-full",
    );
    await expect(others).toContainText("FIXTURE injection 50 mL and 2 more");
    await expect(page.getByRole("link", { name: "All 15 brands of FIXTUROL" })).toHaveAttribute(
      "href",
      "/drugs/fixture-generic#brands",
    );
    const related = page.getByRole("navigation", { name: "Related resources" });
    await expect(related.getByRole("link")).toHaveText([
      "FIXTUROL doses: Dog, Cat",
      "FIXTUROL safety (3)",
    ]);
    await noOverflow(page);
    await scan(page, `product with alternatives @ ${width}`);
  });
}

test("a product without other brands, doses or notes shows no empty sections", async ({ page }) => {
  await page.route("https://dailymed.nlm.nih.gov/**", (r) => r.abort());
  await page.goto("/products/fixture-full");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Alternative brands" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Related resources" })).toHaveCount(0);
});

test("a medicine is saved, listed after a reload, and removed", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/saved");
  await expect(page.getByText("Nothing saved yet.")).toBeVisible();

  await page.goto("/products/fixture-plain");
  const save = page.getByRole("button", { name: "Save FIXTURE plain" });
  await expect(save).toBeEnabled();
  await expect(save).toHaveAttribute("aria-pressed", "false");
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await page.goto("/drugs/fixture-a");
  await page.getByRole("button", { name: "Save FIXTURE-A" }).click();

  await page.goto("/saved");
  const list = page.getByRole("list", { name: "Saved medicines" });
  await expect(list.getByRole("link")).toHaveText([/FIXTURE-A/, /FIXTURE plain.*FIXTUROL/]);
  await noOverflow(page);
  await scan(page, "saved medicines");
  await page.reload();
  await page.getByRole("button", { name: "Remove FIXTURE-A" }).click();
  await expect(list.getByRole("link")).toHaveCount(1);
  await list.getByRole("link", { name: /FIXTURE plain/ }).click();
  await expect(page).toHaveURL(/\/products\/fixture-plain$/);
  await page.getByRole("button", { name: "Save FIXTURE plain" }).click();
  await page.goto("/saved");
  await expect(page.getByText("Nothing saved yet.")).toBeVisible();
});

test("a browser that refuses storage says so instead of pretending", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.goto("/products/fixture-plain");
  const save = page.getByRole("button", { name: "Save FIXTURE plain" });
  await save.click();
  await expect(page.getByText("This browser does not allow saving.")).toBeVisible();
  await expect(save).toHaveAttribute("aria-pressed", "false");
});

test("conditions lead to medicines with a published dose", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/classes");
  await page.getByRole("link", { name: "Browse by condition" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Medicines by condition");
  await scan(page, "conditions");
  await page
    .getByRole("main")
    .getByRole("link", { name: /FIXTURE condition/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("FIXTURE condition");
  const medicine = page.getByRole("main").getByRole("link", { name: /FIXTUROL/ });
  await expect(medicine).toContainText("Dog, Cat");
  await expect(medicine).toHaveAttribute("href", "/drugs/fixture-generic#dosing");
  await noOverflow(page);
});

test("search suggests a condition", async ({ page }) => {
  await mockSearch(page, (route) =>
    json(route, {
      generics: [],
      products: [],
      companies: [],
      indications: [{ name: "FIXTURE condition", slug: "fixture-condition" }],
      did_you_mean: [],
    }),
  );
  await page.goto("/search");
  await page.locator("#global-search").pressSequentially("condition");
  await expect(page.getByRole("option", { name: "FIXTURE condition" })).toHaveAttribute(
    "href",
    "/indications/fixture-condition",
  );
});

// The service worker is blocked elsewhere because page.route() cannot see through it. Here it is
// the thing under test, against the real build, with the connection really cut.
test.describe("without a connection", () => {
  test.use({ serviceWorkers: "allow" });
  test.skip(({ browserName }) => browserName !== "chromium", "offline switch needs Chromium");

  test("saved and recently opened medicines still open", async ({ page, context, tolerate }) => {
    tolerate(/.*/); // cutting the connection makes every other request fail on purpose
    await page.goto("/calculators");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    const has = (path: string) => page.evaluate(async (p) => !!(await caches.match(p)), path);

    // Opened by links inside the site, which never load a whole page.
    await page.goto("/drugs/fixture-a");
    await page.getByRole("button", { name: "Save FIXTURE-A" }).click();
    await page.goto("/indications/fixture-condition");
    await page
      .getByRole("main")
      .getByRole("link", { name: /FIXTUROL/ })
      .click();
    await expect(page).toHaveURL(/\/drugs\/fixture-generic/);
    for (const p of ["/saved", "/offline", "/drugs/fixture-a", "/drugs/fixture-generic"])
      await expect.poll(() => has(p), { timeout: 30_000 }).toBe(true);

    await context.setOffline(true);
    await page.goto("/saved");
    await page.getByRole("link", { name: /FIXTURE-A/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("FIXTURE-A");
    await page.goto("/drugs/fixture-generic");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("FIXTURE-GENERIC");
    // A page that was never opened gives the offline page, with the saved medicines on it.
    await page.goto("/companies/fixture-maker");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("You are offline");
    await expect(page.getByRole("link", { name: /FIXTURE-A/ })).toBeVisible();
    await context.setOffline(false);
  });
});
