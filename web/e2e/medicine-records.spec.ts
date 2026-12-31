import { mockSignedIn, waitForHydration } from "./helpers";
import { expect, test } from "./fixtures";

/** Invented medicine and round numbers: these check the wiring, never a clinical value. */
const dose = {
  id: 1,
  species: "dog",
  species_name: "Dog",
  indication: null,
  route: "PO",
  country: null,
  dose_min: "1.0000",
  dose_max: "2.0000",
  dose_unit: "mg/kg",
  interval_hours: null,
  max_single_dose: null,
  max_single_dose_unit: null,
  product: null,
  product_name: null,
  sources: [{ id: 1, title: "Fixture label", url: "https://example.org/label" }],
};
const products = [
  { slug: "fixture-1", name: "Fixture-1", country: "US", mg_per_ml: "10", composition: "" },
  { slug: "fixture-2", name: "Fixture-2", country: "US", mg_per_ml: null, composition: "25 MG" },
];

for (const doses of [[dose], []]) {
  test(`medicine picker ${doses.length ? "fills a reviewed dose" : "says when no dose is checked"}`, async ({
    page,
  }) => {
    await page.route("**/api/v1/search?**", (r) =>
      r.fulfill({ json: { generics: [{ name: "Fixturol", slug: "fixturol" }] } }),
    );
    await page.route("**/api/v1/generics/fixturol/dosing**", (r) =>
      r.fulfill({ json: { name: "Fixturol", slug: "fixturol", doses, products } }),
    );
    await page.goto("/calculators/dose-calculator");
    const medicine = page.getByLabel("Medicine");
    await waitForHydration(medicine);
    await medicine.fill("fixt");
    await page.getByRole("button", { name: "Fixturol" }).click();
    await page.getByLabel("Body weight").fill("10");
    if (!doses.length) {
      await expect(page.getByText("No checked dose for Fixturol yet.")).toBeVisible();
      await expect(page.getByLabel("Dose rate (mg/kg)")).toHaveValue("");
      return;
    }
    await page.getByLabel("Animal").selectOption("dog");
    const result = page.locator('main [aria-live="polite"]');
    await expect(result).toContainText("10.00 to 20.00 mg");
    await page.getByLabel("Product", { exact: true }).selectOption("fixture-1");
    await expect(result).toContainText("1.00 to 2.00 mL");
    // A product whose strength is not stated clears the old strength instead of keeping it.
    await page.getByLabel("Product", { exact: true }).selectOption("fixture-2");
    await expect(result).toContainText("Add the product concentration");
    // Typing a rate replaces the reviewed range.
    await page.getByLabel("Dose rate (mg/kg)").fill("3");
    await expect(result).toContainText("30.00 mg");
  });
}

test("my records asks a signed-out visitor to sign in", async ({ page }) => {
  await page.goto("/records");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("My records");
  await expect(page.locator("main").getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/login?next=/records",
  );
});

test("a reminder can be moved to another date", async ({ page }) => {
  await mockSignedIn(page);
  const record = {
    id: 5,
    kind: "vaccination",
    title: "Fixture booster",
    animal: "Fixture",
    species: null,
    species_name: null,
    age: "",
    weight: "",
    details: [],
    notes: "",
    remind_on: "2099-01-10",
    repeat_every: null,
    repeat_unit: "",
    repeat_left: null,
    done_at: null,
    created_at: "2026-12-01T00:00:00Z",
  };
  let sent: unknown = null;
  await page.route("**/api/v1/my/records/**", (r) => {
    if (r.request().method() === "PATCH") {
      sent = r.request().postDataJSON();
      Object.assign(record, sent);
      return r.fulfill({ json: record });
    }
    return r.fulfill({ json: { results: [record], has_more: false } });
  });
  await page.route("**/api/v1/auth/csrf**", (r) => r.fulfill({ json: { csrfToken: "fixture" } }));
  await page.goto("/records");
  const more = page.getByRole("button", { name: "Actions for Fixture booster" });
  await more.click();
  await page.getByRole("button", { name: "Change date" }).click();
  await page.getByLabel("Reminder date for Fixture booster").fill("2099-02-20");
  await page.getByRole("button", { name: "Save date" }).click();
  await expect(more).toBeVisible();
  await expect(page.getByText(/Reminder .*20.*2099/)).toBeVisible();
  expect(sent).toEqual({ remind_on: "2099-02-20" });
});

test("a due record shows its amounts, and deleting it asks first", async ({ page }) => {
  await mockSignedIn(page);
  const calls: string[] = [];
  const record = {
    id: 6,
    kind: "dose",
    title: "Fixture dose",
    animal: "Fixture",
    species_name: null,
    age: "",
    weight: "",
    details: [["Fixture amount", "1.0000 mg"]],
    notes: "Fixture note",
    remind_on: "2020-01-01",
    repeat_every: null,
    repeat_unit: "",
    repeat_left: null,
    done_at: null,
    created_at: "2026-12-01T00:00:00Z",
  };
  await page.route("**/api/v1/my/records/**", (r) => {
    const method = r.request().method();
    if (method !== "GET") calls.push(`${method} ${r.request().postData() ?? ""}`.trim());
    if (method === "DELETE") return r.fulfill({ status: 204 });
    return r.fulfill({ json: { results: [record], has_more: false, due: 1 } });
  });
  await page.route("**/api/v1/auth/csrf**", (r) => r.fulfill({ json: { csrfToken: "fixture" } }));
  await page.goto("/records");
  // The amount and the due date need no tap; the note opens from the title.
  await expect(page.getByText("1.0000 mg")).toBeVisible();
  await expect(page.getByText(/^Due .*2020/)).toBeVisible();
  await expect(page.getByText("Fixture note")).toBeHidden();
  await page.getByRole("button", { name: "Fixture dose", exact: true }).click();
  await expect(page.getByText("Fixture note")).toBeVisible();
  await page.getByRole("button", { name: "Mark done" }).click();
  await expect.poll(() => calls).toEqual(['PATCH {"done":true}']);
  await page.getByRole("button", { name: "Actions for Fixture dose" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  expect(calls).toHaveLength(1);
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect.poll(() => calls.length).toBe(2);
});

test("a medicine can be chosen by brand, with an animal that has no checked dose", async ({
  page,
}) => {
  await page.route("**/api/v1/search?**", (r) =>
    r.fulfill({
      json: {
        generics: [{ name: "Fixturol", slug: "fixturol", brands: ["Fixture-1"] }],
        products: [
          { name: "Fixture-1", slug: "fixture-1", generic: "Fixturol", generic_slug: "fixturol" },
        ],
      },
    }),
  );
  await page.route("**/api/v1/generics/fixturol/dosing**", (r) =>
    r.fulfill({ json: { name: "Fixturol", slug: "fixturol", doses: [dose], products } }),
  );
  await page.goto("/calculators/dose-calculator");
  const medicine = page.getByLabel("Medicine");
  await waitForHydration(medicine);
  await page.getByLabel("Animal").selectOption("cattle");
  await medicine.fill("fixture-1");
  await page.getByRole("button", { name: "Fixture-1 Fixturol", exact: true }).click();
  await expect(page.getByLabel("Product", { exact: true })).toHaveValue("fixture-1");
  await expect(page.getByLabel("Product concentration")).toHaveValue("10");
  // The animal stays chosen, and a dog's dose is never offered for it.
  await expect(page.getByLabel("Animal")).toHaveValue("cattle");
  await expect(page.getByText(/No checked dose for Fixturol in fixture-cattle yet/)).toBeVisible();
  await expect(page.getByLabel("Dose rate (mg/kg)")).toHaveValue("");
});
