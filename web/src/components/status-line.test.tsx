import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Status } from "@/lib/api";
import { StatusLine, StatusText } from "./status-line";

/**
 * Review-status invariants from docs/CLINICAL_GOVERNANCE.md as the visitor sees them: unreviewed,
 * imported or development data must never carry a "Verified" or "Expert reviewed" badge, whatever
 * combination of fields the API sends. The state sits behind a (?) button: its accessible name says it,
 * and nothing about review is printed on the page itself.
 */
const status = (over: Partial<Status>): Status => ({
  code: "verified",
  label: "x",
  is_development_data: false,
  reviewed_at: "2026-01-15",
  ...over,
});
const html = (s: Status) => renderToStaticMarkup(<StatusLine status={s} />);
const printed = (s: Status) =>
  html(s)
    .replace(/<[^>]+>/g, " ")
    .trim();
/** What a visitor or a screen reader can learn: the button's name plus anything printed. */
const text = (s: Status) => `${/aria-label="([^"]*)"/.exec(html(s))?.[1] ?? ""} ${printed(s)}`;
const hasReviewedBadge = (t: string) => /\bVerified\b|\bExpert reviewed\b/.test(t);

describe("StatusLine labels", () => {
  it.each([
    ["verified", "Verified"],
    ["expert_reviewed", "Expert reviewed"],
    ["official_regulatory", "Official listing"],
    ["manufacturer_supplied", "Manufacturer supplied"],
    ["source_found_pending_review", "Pending review"],
    ["needs_verification", "Needs verification"],
    ["imported_unverified", "Not reviewed"],
    ["deprecated", "Deprecated"],
  ])("%s is shown as %s", (code, label) => {
    expect(text(status({ code }))).toContain(label);
  });

  it("falls back to 'Needs verification', never to a reviewed label, for an unknown code", () => {
    const t = text(status({ code: "something_new" }));
    expect(t).toContain("Needs verification");
    expect(hasReviewedBadge(t)).toBe(false);
  });
});

describe("the page itself shows no review label", () => {
  it.each([
    "verified",
    "expert_reviewed",
    "official_regulatory",
    "manufacturer_supplied",
    "imported_unverified",
  ])("%s prints nothing", (code) => {
    expect(printed(status({ code }))).toBe("");
  });

  it("an application is never described as approved", () => {
    const t = renderToStaticMarkup(
      <StatusText
        state="official_regulatory"
        status={status({ code: "official_regulatory" })}
        what="product"
        listingKind="application"
      />,
    );
    expect(t).toContain("It is not an approval.");
    expect(t).toContain("No clinician has reviewed it.");
  });
});

describe("a reviewed badge is impossible for unreviewed data", () => {
  const REVIEWED_CODES = ["verified", "expert_reviewed"];

  it.each(REVIEWED_CODES)(
    "development data wins over the code %s: shown as development, not verified",
    (code) => {
      const t = text(status({ code, is_development_data: true }));
      expect(t).toContain("Development data, not verified");
      expect(hasReviewedBadge(t)).toBe(false);
    },
  );

  it.each(REVIEWED_CODES)(
    "an unverified import is never shown as reviewed, even if the code says %s",
    (code) => {
      const t = text(status({ code, is_unverified_import: true }));
      expect(t).toContain("Not reviewed");
      expect(hasReviewedBadge(t)).toBe(false);
    },
  );

  it("gives a review date only for a genuinely reviewed record", () => {
    const say = (state: "expert_reviewed" | "official_regulatory" | "imported") =>
      renderToStaticMarkup(<StatusText state={state} status={status({})} what="dose" />);
    expect(say("expert_reviewed")).toMatch(/A reviewer checked this dose .* on /);
    for (const state of ["official_regulatory", "imported"] as const) {
      expect(say(state)).not.toContain("A reviewer checked");
      expect(say(state)).toContain("No clinician has reviewed it.");
    }
  });
});
