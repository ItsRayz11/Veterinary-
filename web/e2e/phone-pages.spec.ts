import { expect, test } from "./fixtures";
import { waitForHydration } from "./helpers";

test.describe("reference pages on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("a table reads as two-line rows, without sideways scrolling", async ({ page }) => {
    await page.goto("/species/cattle");
    const table = page.getByRole("table");
    await expect(table).toBeVisible();
    // Still a table to assistive technology, although its rows are laid out as blocks.
    await expect(page.getByRole("columnheader")).toHaveCount(4);
    const second = page.getByRole("row", { name: /FIXTURE-medicine-2 / });
    // The name on the first line, the other cells together on the line below it.
    const cells = second.getByRole("cell");
    const top = (n: number) => cells.nth(n).evaluate((e) => e.getBoundingClientRect().top);
    expect(await top(1)).toBeGreaterThan(await top(0));
    expect(Math.abs((await top(2)) - (await top(1)))).toBeLessThan(4);
    expect((await second.boundingBox())!.height).toBeLessThan(90);
    const overflow = await table.evaluate((e) => {
      const box = e.parentElement!;
      return [box.scrollWidth - box.clientWidth, document.documentElement.scrollWidth - innerWidth];
    });
    expect(overflow).toEqual([0, 0]);
  });

  test("a long table shows 12 rows until asked for all", async ({ page }) => {
    await page.goto("/species/cattle");
    const last = page.getByRole("link", { name: "FIXTURE-medicine-15" });
    await expect(page.getByRole("link", { name: "FIXTURE-medicine-12" })).toBeVisible();
    await expect(last).toBeHidden();
    const more = page.getByRole("button", { name: "Show all 15" });
    await waitForHydration(more);
    await more.click();
    await expect(last).toBeVisible();
    await page.getByRole("button", { name: "Show fewer" }).click();
    await expect(last).toBeHidden();
  });

  test("the breadcrumb is one back link to the parent page", async ({ page }) => {
    await page.goto("/species/cattle");
    const trail = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(trail.getByRole("link")).toHaveCount(1);
    await expect(trail.getByRole("link", { name: "Species" })).toHaveAttribute("href", "/species");
  });

  test("chips form an equal grid, so none is hidden off screen", async ({ page }) => {
    await page.goto("/species/cattle");
    const chips = page.getByRole("navigation", { name: /^Kinds of/ }).getByRole("list");
    const boxes = await chips
      .getByRole("listitem")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    expect(boxes.length).toBeGreaterThan(1);
    for (const b of boxes) {
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(375);
      expect(Math.abs(b.width - boxes[0].width)).toBeLessThan(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });

  test("a help note stays inside the screen", async ({ page }) => {
    await page.goto("/interactions");
    const help = page
      .getByRole("main")
      .getByRole("button", { name: /^About/ })
      .first();
    await waitForHydration(help);
    await help.click();
    const note = page.getByRole("region", { name: /^About/ });
    const box = (await note.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  });
});

test("wider screens keep the full table and the full trail", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/species/cattle");
  await expect(page.getByRole("link", { name: "FIXTURE-medicine-15" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Show all/ })).toBeHidden();
  const trail = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(trail.getByRole("link")).toHaveCount(2);
});
