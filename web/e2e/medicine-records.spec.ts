import { waitForHydration } from "./helpers";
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
