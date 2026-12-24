import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

/** Runs axe-core (WCAG 2.0/2.1/2.2 A and AA plus best-practice) and fails with a readable summary. */
export async function scan(page: Page, label: string) {
  // Measure what people see once the page has settled: during an entrance fade, text is briefly
  // semi-transparent and its contrast is (correctly) lower, which made results depend on timing.
  // Scroll-linked animations are skipped: they follow the scrollbar and never "finish".
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline === document.timeline)
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const summary = violations.map(
    (v) => `[${v.impact}] ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(" ")}`,
  );
  expect(summary, `axe violations on ${label}`).toEqual([]);
}
