import { waitForHydration } from "./helpers";
import { expect, test } from "./fixtures";

/** Invented store and brand: these check the wiring, never real stock or prices. */
const store = {
  id: 1,
  name: "Fixture Vet Store",
  kind: "offline",
  kind_label: "Physical store",
  country: "GB",
  city: "Testville",
  address: "1 Test Road",
  phone: "+44 0000 000000",
  website: "",
};
const available = {
  id: 7,
  brand: "Fixturol",
  contains: "Fixture ingredient",
  maker: "Fixture Labs",
  pack: "100 mL",
  price: "12.50",
  currency: "GBP",
  price_on: "2026-12-01",
  counted_on: "2026-12-20",
  product: null,
  store,
};

test("find a medicine shows the store, its price and a call link", async ({ page }) => {
  await page.route("**/api/v1/stores/**", (r) =>
    r.fulfill({
      json: r.request().url().includes("availability")
        ? { results: r.request().url().includes("fixturol") ? [available] : [] }
        : {
            results: [store],
            has_more: false,
            cities: [{ country: "GB", city: "Testville", stores: 1 }],
          },
    }),
  );
  await page.goto("/stores");
  const q = page.getByLabel("Medicine", { exact: true });
  await waitForHydration(q);
  await expect(page.getByRole("heading", { name: "Fixture Vet Store" })).toBeVisible();
  await q.fill("fixturol");
  const table = page.getByRole("table", { name: "Stores with this medicine" });
  await expect(table).toContainText("GBP 12.50");
  await expect(table.getByRole("link", { name: store.phone })).toHaveAttribute(
    "href",
    "tel:+440000000000",
  );
  await expect(page).toHaveURL(/q=fixturol/);
  await q.fill("nothing");
  await expect(page.getByText("No store has listed “nothing” yet.")).toBeVisible();
});

test("my store asks a signed-out visitor to sign in", async ({ page }) => {
  await page.goto("/my-store");
  await expect(page.locator("main").getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/login?next=/my-store",
  );
});
