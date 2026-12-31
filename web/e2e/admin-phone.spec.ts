import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { waitForHydration } from "./helpers";

const RECORDS = Array.from({ length: 3 }, (_, i) => ({
  model: "pharma.product",
  id: i + 1,
  label: `FIXTURE-record-${i + 1}`,
  review_status: "needs_verification",
  is_development_data: true,
  has_source: false,
  updated_at: "2026-01-01T00:00:00Z",
}));
const list = (results: unknown[]) => ({ count: results.length, results });

/** A signed-in admin, with the staff endpoints these tests touch. */
async function signIn(page: Page, onCall: (path: string) => void = () => {}) {
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1", "").replace(/\/$/, "");
    onCall(`${path}${url.search}`);
    const body: Record<string, unknown> = {
      "/auth/session": {
        user: {
          id: 1,
          username: "FIXTURE-admin",
          role: "admin",
          mfa_enabled: true,
          mfa_verified: true,
        },
      },
      "/staff/summary": {
        review_queue: { "pharma.product": 3 },
        price_submissions_pending: 0,
        question_reports_open: 0,
        role: "admin",
        can_approve_clinical: true,
      },
      "/staff/pipeline/facets": { type: [], country: [], provider: [], recommendation: [] },
      "/staff/pipeline/groups": { groups: [] },
    };
    await route.fulfill({
      json:
        body[path] ??
        (path === "/staff/review-queue"
          ? list(RECORDS)
          : path === "/staff/sources"
            ? list([])
            : null),
    });
  });
}
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test.describe("admin panel on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the section bar stays in reach and opens every section", async ({ page }) => {
    await signIn(page);
    await page.goto("/admin-panel?section=queue");
    const bar = page.getByRole("button", { name: /Review queue.*All sections/ });
    await expect(bar).toBeVisible();
    await waitForHydration(bar);
    await page.evaluate(() => scrollTo(0, 400));
    await expect(bar).toBeInViewport();
    // By keyboard, so focus has a place to return to (Safari does not focus a clicked button).
    await bar.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Admin sections" });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(bar).toBeFocused();
    await bar.click();
    await sheet.getByRole("button", { name: "Source registry" }).click();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/section=sources/);
    await expect(page.getByRole("button", { name: /Source registry.*All sections/ })).toBeVisible();
  });

  test("a queue record takes two lines and keeps every action within thumb reach", async ({
    page,
  }) => {
    await signIn(page);
    await page.goto("/admin-panel?section=queue");
    const row = page.getByRole("row", { name: /FIXTURE-record-2/ });
    await expect(row).toBeVisible();
    expect((await row.boundingBox())!.height).toBeLessThanOrEqual(90);
    // Type and status run together on one line (the dot between them is drawn by CSS).
    const bottom = async (text: string) => {
      const box = (await row.getByText(text, { exact: true }).boundingBox())!;
      return box.y + box.height;
    };
    const gap = (await bottom("Products")) - (await bottom("Needs verification"));
    expect(Math.abs(gap)).toBeLessThan(4);
    const more = row.getByRole("button", { name: "Actions for FIXTURE-record-2" });
    await waitForHydration(more);
    const thumb = async (l: Locator) => {
      const box = (await l.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(375);
    };
    await thumb(row.getByRole("button", { name: "FIXTURE-record-2", exact: true }));
    await thumb(more);
    // By keyboard: opens, Escape closes it and gives the focus back.
    await more.press("Enter");
    const status = row.getByRole("button", { name: "Change status" });
    await thumb(status);
    await thumb(row.getByRole("button", { name: "History" }));
    await page.keyboard.press("Escape");
    await expect(status).toBeHidden();
    await expect(more).toBeFocused();
    await more.click();
    await status.click();
    await expect(
      page.getByRole("dialog", { name: "Change status: FIXTURE-record-2" }),
    ).toBeVisible();
    expect(await sideways(page)).toBe(0);
  });

  test("a long form keeps its title and Save button on screen", async ({ page }) => {
    await signIn(page);
    await page.goto("/admin-panel?section=sources");
    const add = page.getByRole("button", { name: "Register a source" });
    await waitForHydration(add);
    await add.click();
    const form = page.getByRole("dialog", { name: "Register a source" });
    const heading = form.getByRole("heading", { name: "Register a source" });
    const top = async (l: Locator) => (await l.boundingBox())!;
    // The title must not cover the first field's label.
    const label = await top(form.getByText("Display name"));
    const head = await top(heading);
    expect(label.y).toBeGreaterThanOrEqual(head.y + head.height);
    await form.evaluate((e) => e.scrollTo(0, 900));
    await expect(heading).toBeInViewport({ ratio: 1 });
    await expect(form.getByRole("button", { name: "Save" })).toBeInViewport({ ratio: 1 });
    // One scroll area: the sheet itself, flush with the bottom of the screen.
    await expect
      .poll(async () => {
        const b = (await form.boundingBox())!;
        return Math.round(b.y + b.height);
      })
      .toBe(812);
  });

  test("searching the pipeline asks the server once, not per letter", async ({ page }) => {
    const calls: string[] = [];
    await signIn(page, (p) => p.includes("q=") && calls.push(p));
    await page.goto("/admin-panel?section=pipeline");
    const box = page.getByLabel("Search records");
    await waitForHydration(box);
    await box.pressSequentially("enro", { delay: 40 });
    await expect.poll(() => calls.length).toBeGreaterThan(0);
    expect(calls).toEqual([expect.stringMatching(/q=enro$/)]);
    await expect(page.getByLabel("Record type")).toBeHidden();
    await page.getByRole("button", { name: "More filters" }).click();
    await expect(page.getByLabel("Record type")).toBeVisible();
  });
});

test("on a computer the sidebar replaces the section bar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  await page.goto("/admin-panel?section=queue");
  await expect(page.getByRole("navigation", { name: "Admin sections" })).toBeVisible();
  await expect(page.getByRole("button", { name: /All sections/ })).toBeHidden();
});
