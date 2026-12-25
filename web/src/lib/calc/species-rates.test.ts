import { describe, expect, it } from "vitest";
import { SPECIES_RATES, reviewedRates } from "./species-rates";

describe("species fluid rates", () => {
  it("shows only rows a veterinarian has dated", () => {
    const [first, ...rest] = SPECIES_RATES;
    const rows = [
      { ...first, reviewedOn: "2026-12-25" },
      ...rest.map((r) => ({ ...r, reviewedOn: null })),
    ];
    expect(reviewedRates(rows).map((r) => r.id)).toEqual([first.id]);
  });

  it("gives every row a source link and an ordered range", () => {
    for (const r of SPECIES_RATES) {
      expect(r.url).toMatch(/^https:\/\//);
      expect(Number(r.min)).toBeGreaterThan(0);
      if (r.max) expect(Number(r.max)).toBeGreaterThan(Number(r.min));
    }
  });
});
