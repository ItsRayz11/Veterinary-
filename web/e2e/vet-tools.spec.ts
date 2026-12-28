import type { Page } from "@playwright/test";
import { scan } from "./axe";
import { expect, test } from "./fixtures";
import { waitForHydration } from "./helpers";

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

for (const width of [375, 1280]) {
  test(`the dose sheet works out every medicine from one weight @ ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/calculators/dose-sheet");
    await waitForHydration(page.getByLabel("Body weight"));
    await page.getByLabel("Medicine", { exact: true }).fill("Fixturol");
    await page.getByLabel("Dose (mg/kg)").fill("5");
    await page.getByLabel("Strength (mg/mL)").fill("100");
    await expect(page.getByText("Needs weight and dose")).toBeVisible();
    await page.getByLabel("Body weight").fill("400");
    await expect(page.getByLabel("Result for Fixturol")).toHaveText("20.00 mL2000.00 mg");

    await page.getByRole("button", { name: "Add a medicine" }).click();
    await page.getByLabel("Medicine", { exact: true }).nth(1).fill("Tablet");
    await page.getByLabel("Dose (mg/kg)").nth(1).fill("2");
    await expect(page.getByLabel("Result for Tablet")).toHaveText("800.00 mg");
    await noOverflow(page);
    await scan(page, `dose sheet @ ${width}`);

    // On paper: the whole name in a table, none of the site's own bars.
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("cell", { name: "Fixturol" })).toBeVisible();
    await expect(page.getByRole("banner")).toBeHidden();
    await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
    await page.emulateMedia({ media: "screen" });

    // The list is kept for next time; the weight of this patient is not.
    await page.reload();
    await expect(page.getByLabel("Medicine", { exact: true })).toHaveCount(2);
    await expect(page.getByLabel("Medicine", { exact: true }).first()).toHaveValue("Fixturol");
    await expect(page.getByLabel("Body weight")).toHaveValue("");
    await page.getByRole("button", { name: "Remove Fixturol" }).click();
    await expect(page.getByLabel("Medicine", { exact: true })).toHaveCount(1);
  });

  test(`calculators, converter and abbreviations fit and pass axe @ ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/calculators");
    await expect(page.locator("main section").getByRole("listitem")).toHaveCount(16);
    await noOverflow(page);
    await scan(page, `calculators @ ${width}`);

    await page.goto("/calculators/unit-converter");
    await waitForHydration(page.getByLabel("Quantity"));
    await page.getByLabel("Quantity").selectOption("temperature");
    await page.getByLabel("Value").fill("38.5");
    await expect(page.getByText("101.3")).toBeVisible();
    await noOverflow(page);
    await scan(page, `unit converter @ ${width}`);

    await page.goto("/study/abbreviations");
    await waitForHydration(page.getByLabel("Find an abbreviation or a word"));
    await page.getByLabel("Find an abbreviation or a word").fill("p.r.n.");
    await expect(page.getByText("As needed")).toBeVisible();
    await expect(page.getByRole("term")).toHaveCount(1);
    await noOverflow(page);
    await scan(page, `abbreviations @ ${width}`);
  });
}

test("optional fields add results, and the formula names its source", async ({ page }) => {
  await page.goto("/calculators/energy-need");
  await waitForHydration(page.getByLabel("Body weight"));
  await page.getByLabel("Body weight").fill("16");
  await expect(page.getByText("560 kcal/day", { exact: true })).toBeVisible();
  await expect(page.getByText("Daily need", { exact: true })).toHaveCount(0);
  await page.getByLabel("Factor").fill("1.5");
  await expect(page.getByText("840 kcal/day", { exact: true })).toBeVisible();
  await page.getByText("Formula and steps").click();
  await expect(page.getByRole("link", { name: /AAHA Nutrition/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined)); // leaving mid-download is an error in Firefox

  await page.goto("/calculators/body-surface-area");
  await waitForHydration(page.getByLabel("Animal"));
  await page.getByLabel("Animal").selectOption("dog");
  await page.getByLabel("Body weight").fill("10");
  await expect(page.getByText("0.469 m²")).toBeVisible();
});

test("a note is kept on a saved medicine, and removing it asks first", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/products/fixture-full");
  await expect(page.getByRole("button", { name: /^Save / })).toBeEnabled();
  await page.goto("/drugs/fixture-a");
  await page.getByRole("button", { name: "Save FIXTURE-A" }).click();
  await page.goto("/saved");
  await expect(page.getByRole("list", { name: "Recently viewed" })).toContainText("FIXTURE full");
  // A saved medicine is not repeated among the recent ones.
  await expect(page.getByRole("link", { name: /FIXTURE-A/ })).toHaveCount(1);
  await page.getByRole("button", { name: "Add your note on FIXTURE-A" }).click();
  await page.getByLabel("Your note", { exact: true }).fill("Ask about the smaller pack");
  await noOverflow(page);
  await page.getByRole("button", { name: "Save note" }).click();
  await page.reload();
  await expect(page.getByText("Ask about the smaller pack")).toBeVisible();

  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "Remove FIXTURE-A" }).click();
  await expect(page.getByText("Ask about the smaller pack")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove FIXTURE-A" }).click();
  await expect(page.getByText("Nothing saved yet.")).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByRole("list", { name: "Recently viewed" })).toHaveCount(0);
});

// Apart from the test above: after its longer path the scanner crashes Playwright's Firefox, while
// the same steps without the scanner pass there.
test("the note form and the recent list pass axe", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/drugs/fixture-a");
  await page.getByRole("button", { name: "Save FIXTURE-A" }).click();
  await page.goto("/saved");
  await page.getByRole("button", { name: "Add your note on FIXTURE-A" }).click();
  await scan(page, "saved with an open note");
  await page.getByRole("button", { name: "Remove FIXTURE-A" }).click();
  await expect(page.getByRole("list", { name: "Recently viewed" })).toContainText("FIXTURE-A");
  await scan(page, "recently viewed");
});
