import { expect, test } from "./fixtures";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

for (const width of [375, 1280]) {
  test(`product page shows the pack, one composition table and both currencies @ ${width}px`, async ({
    page,
  }) => {
    await page.route("https://dailymed.nlm.nih.gov/**", (r) =>
      r.fulfill({ contentType: "image/png", body: PNG }),
    );
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/products/fixture-full");
    await expect(page.getByRole("img", { name: /FIXTURE full pack/ })).toBeVisible();

    const composition = page.getByRole("table", { name: "Composition" });
    await expect(composition).toHaveCount(1);
    await expect(composition.getByRole("columnheader")).toHaveText(["Ingredient", "Strength"]);
    // Read across on a phone too: name and strength share a line.
    const row = composition.getByRole("row", { name: /FIXTUROL/ });
    const name = (await row.getByRole("rowheader").boundingBox())!;
    const strength = (await row.getByRole("cell").boundingBox())!;
    expect(Math.abs(name.y - strength.y)).toBeLessThan(2);
    await expect(row.getByRole("cell")).toHaveText("1.5 g");

    await expect(page.getByText("FIXTURE text of the label.")).toBeVisible();
    const prices = page.getByRole("table", { name: "Prices in online shops" });
    await expect(prices.getByRole("columnheader")).toHaveText(["Shop", "USD", "PKR"]);
    await expect(prices).toContainText("12.50");
    // The last currency must be readable without swiping the table.
    const pkr = (await prices.getByText("≈ 3,456.70").boundingBox())!;
    expect(pkr.x + pkr.width).toBeLessThanOrEqual(width);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("a picture that cannot load gives way to the drawn placeholder", async ({
  page,
  tolerate,
}) => {
  tolerate(/^404 \/dailymed\/image\.cfm$/);
  await page.route("https://dailymed.nlm.nih.gov/**", (r) =>
    r.fulfill({ status: 404, contentType: "text/plain", body: "" }),
  );
  await page.goto("/products/fixture-full");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("main img")).toHaveCount(0);
});

test("a product known only from a register says where to look instead of showing blanks", async ({
  page,
}) => {
  await page.goto("/products/fixture-plain");
  await expect(page.getByText("Made by FIXTURE maker (PK).")).toBeVisible();
  await expect(page.getByText("Follow the withdrawal period printed on the pack.")).toBeVisible();
  await expect(page.getByText("No price found online yet.")).toBeVisible();
});

test("the calculation test is marked in the browser", async ({ page }) => {
  await page.goto("/study/calculation-test");
  await page.getByLabel("Number of questions").selectOption("5");
  await page.getByRole("button", { name: "Start the test" }).click();
  await expect(page.getByRole("textbox")).toHaveCount(5);
  await page.getByRole("button", { name: "Check my answers" }).click();
  await expect(page.getByRole("heading", { name: /^0 of 5 correct/ })).toBeVisible();
  await expect(page.getByText(/^The answer is/)).toHaveCount(5);
});
