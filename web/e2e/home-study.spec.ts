import { expect, test } from "./fixtures";
import { searchInput, setQuery, waitForHydration } from "./helpers";

test.describe("home and study on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the dilution example follows the slider and always totals one litre", async ({ page }) => {
    await page.goto("/");
    const slider = page.getByRole("slider", { name: "Strength wanted" });
    await expect(slider).toHaveAttribute("aria-valuetext", /250 millilitres of stock and 750/);
    await waitForHydration(slider);
    await slider.focus();
    await page.keyboard.press("End");
    await expect(slider).toHaveAttribute("aria-valuetext", /1000 millilitres of stock and 0/);
    await page.keyboard.press("Home");
    await expect(slider).toHaveAttribute("aria-valuetext", /50 millilitres of stock and 950/);
  });

  test("the species strip swipes inside itself, not the page", async ({ page }) => {
    await page.goto("/");
    const rail = page.getByRole("list", { name: "Browse by species" });
    await rail.evaluate((e) => e.scrollBy(300, 0));
    await expect.poll(() => rail.evaluate((e) => e.scrollLeft)).toBeGreaterThan(100);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });

  test("search suggestions open above the species strip", async ({ page }) => {
    await page.goto("/");
    await waitForHydration(searchInput(page));
    await setQuery(page, "enro");
    const option = page.getByRole("option").first();
    await expect(option).toBeVisible();
    // A real click fails if the photographs cover the list.
    await option.click();
    await expect(page).toHaveURL(/\/drugs\/fixture-enro/);
  });

  test("empty sections are not advertised, and study offers what exists", async ({ page }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: /^Study/ })).toBeVisible();
    await expect(main.getByRole("link", { name: /^(Jobs|Scholarships|Universities)/ })).toHaveCount(
      0,
    );

    await page.goto("/study");
    await expect(main.getByRole("link", { name: /FIXTURE-book-1/ })).toHaveAttribute(
      "href",
      "https://example.org/book-1",
    );
    // Up to eight books are listed here, so five need no "All books" link.
    await expect(main.getByRole("link", { name: /FIXTURE-book-/ })).toHaveCount(5);
    await expect(main.getByRole("link", { name: /^All \d+ books/ })).toHaveCount(0);
    await expect(main.getByText(/In preparation/)).toHaveCount(0);
  });

  test("reduced motion switches scroll-linked movement off", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const names = await page
      .locator(".settle, .bar, .rail-photo img")
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).animationName));
    expect(names.length).toBeGreaterThan(5);
    expect(new Set(names)).toEqual(new Set(["none"]));
  });
});
