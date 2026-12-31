import { expect, test } from "./fixtures";

/** The API sleeps when idle: what a visitor sees and what wakes it (docs/HOSTING.md). */
test("signed out: the proxy answers without the API, which wakes on first use only", async ({
  page,
}) => {
  const health: string[] = [];
  page.on("request", (r) => r.url().includes("/api/v1/health") && health.push(r.url()));
  const session = page.waitForResponse("**/api/v1/auth/session");
  await page.goto("/records");
  const res = await session;
  expect(res.headers()["cache-control"]).toBe("private, no-store");
  expect(await res.json()).toEqual({ user: null });
  await expect(page.getByText("to save calculations, notes and reminders.")).toBeVisible();
  expect(health).toEqual([]);
  await page.keyboard.press("Tab");
  await expect.poll(() => health.length).toBe(1);
  await page.keyboard.press("Tab");
  await page.mouse.move(50, 50);
  expect(health).toHaveLength(1);
});

test("signed in while the API sleeps: the wait is explained", async ({ page }) => {
  await page.route("**/api/v1/auth/session", () => {}); // never answers
  await page.goto("/records");
  await expect(page.getByText(/Waking the server/)).toBeVisible({ timeout: 10_000 });
});
