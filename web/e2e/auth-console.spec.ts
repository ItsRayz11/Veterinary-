import { expect, test } from "./fixtures";
import { headerSignIn, json, mockSearch, setQuery } from "./helpers";

/**
 * Signed-out visitors are detected with `GET /api/v1/auth/session` (200, user null). These tests
 * pin down that (a) a signed-out page load logs no failed request at all and (b) a genuine failure
 * of that check is still reported, while the header falls back to Sign in / Register.
 */
test.describe("auth console behaviour", () => {
  test("signed-out: no failed request, and the UI is correct", async ({ page, observed }) => {
    await page.goto("/");
    await expect(headerSignIn(page)).toBeVisible();
    await expect(page.getByRole("link", { name: "Register" })).toBeVisible();
    // No visible error banner or crash screen (Next keeps an empty route-announcer alert in the
    // DOM, so only alerts that actually say something count).
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);

    expect(observed.expected).toEqual([]);
    expect(observed.unexpected).toEqual([]);
  });

  test("an unexpected failure is NOT hidden by the allow-list", async ({
    page,
    observed,
    tolerate,
  }) => {
    tolerate(/500 \/api\/v1\/search/); // this test provokes it on purpose and asserts it is seen
    await mockSearch(page, (route) => route.fulfill({ status: 500, body: "boom" }));
    await page.goto("/search");
    await setQuery(page, "anything");
    await expect.poll(() => observed.unexpected.join()).toContain("500 /api/v1/search");
  });

  test("a failed session check is still reported", async ({ page, observed, tolerate }) => {
    tolerate(/500 \/api\/v1\/auth\/session/);
    await page.route("**/api/v1/auth/session**", (route) => json(route, { detail: "boom" }, 500));
    await page.goto("/");
    await expect.poll(() => observed.unexpected.join()).toContain("500 /api/v1/auth/session");
    // The header still falls back to the signed-out controls instead of breaking.
    await expect(headerSignIn(page)).toBeVisible();
  });
});
