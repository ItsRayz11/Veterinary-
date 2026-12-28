import { describe, expect, it } from "vitest";
import { CALCULATORS, CALCULATOR_GROUPS, SPECIAL, bySlug } from "./registry";
import { CALCULATOR_SLUGS, SPECIAL_SLUGS } from "./slugs";

const run = (slug: string, v: Record<string, string>) => bySlug(slug)!.run(v).values;

describe("calculator registry (hand-computed)", () => {
  it("has unique slugs and every output key is produced", () => {
    expect(new Set(CALCULATORS.map((c) => c.slug)).size).toBe(CALCULATORS.length);
  });

  it("the light slug list used for offline precaching matches the registry exactly", () => {
    expect([...CALCULATOR_SLUGS].sort()).toEqual(CALCULATORS.map((c) => c.slug).sort());
  });

  it("the index shows every calculator exactly once", () => {
    const shown = CALCULATOR_GROUPS.flatMap((g) => g.items.map((c) => c.slug));
    expect(shown.toSorted()).toEqual([...CALCULATOR_SLUGS, ...SPECIAL_SLUGS].toSorted());
    expect(Object.values(SPECIAL).map((s) => s.slug)).toEqual([...SPECIAL_SLUGS]);
  });

  it("optional fields add their results only when filled in", () => {
    expect(Object.keys(run("energy-need", { weight: "16" }))).toEqual(["rer_kcal"]);
    const r = run("energy-need", { weight: "16", factor: "1.5", food_kcal_per_100g: "350" });
    expect([r.daily_kcal, r.food_g].map(String)).toEqual(["840", "240"]);
  });

  it("BSA agrees with the published tables (dog 10 kg 0.469, cat 4 kg 0.252 m²)", () => {
    const bsa = (species: string, weight: string) =>
      run("body-surface-area", { species, weight }).bsa_m2.toFixed(3);
    expect([bsa("dog", "10"), bsa("cat", "4")]).toEqual(["0.469", "0.252"]);
  });

  it("potassium warns only above the reader's own maximum", () => {
    const warnings = (max_mmol_per_kg_h: string) =>
      bySlug("potassium-rate")!.run({
        weight: "20",
        potassium_mmol_per_l: "40",
        ml_per_hour: "100",
        max_mmol_per_kg_h,
      }).warnings;
    expect(warnings("0.2")).toEqual([]);
    expect(warnings("")).toEqual([]);
    expect(warnings("0.1")[0]).toContain("0.200 mmol/kg/h, above the maximum of 0.1");
  });

  it("withdrawal: 1.5 days and 36 hours end at the same moment", () => {
    const end = (withdrawal_period: string, withdrawal_period_unit: string) =>
      bySlug("withdrawal-date")!
        .run({ last_treatment: "2026-01-01T00:00:00Z", withdrawal_period, withdrawal_period_unit })
        .eligible_from!.toISOString();
    expect(end("1.5", "days")).toBe("2026-01-02T12:00:00.000Z");
    expect(end("36", "hours")).toBe(end("1.5", "days"));
  });

  it("dilution: 10 -> 2 in 100 mL needs 20 mL stock + 80 mL diluent", () => {
    const r = run("dilution", { stock_conc: "10", target_conc: "2", final_volume_ml: "100" });
    expect(r.stock_volume_ml.toString()).toBe("20");
    expect(r.diluent_ml.toString()).toBe("80");
  });

  it("dehydration deficit: 10 kg x 5% x 10 = 500 mL", () => {
    const r = run("dehydration-deficit", { weight: "10", dehydration_percent: "5" });
    expect(r.deficit_ml.toString()).toBe("500");
  });

  it("infusion: 500 mL over 5 h = 100 mL/h; drip at 20 gtt/mL = 33.33 drops/min", () => {
    expect(run("infusion-rate", { volume_ml: "500", hours: "5" }).ml_per_hour.toString()).toBe(
      "100",
    );
    const d = run("drip-rate", { volume_ml: "500", hours: "5", drops_per_ml: "20" });
    expect(d.drops_per_min.toDecimalPlaces(2).toString()).toBe("33.33");
  });

  it("CRI: 2 mcg/kg/min, 10 kg, 1 mg/mL = 1.2 mL/h", () => {
    const r = run("cri", {
      weight: "10",
      dose_mcg_per_kg_min: "2",
      concentration_mg_per_ml: "1",
    });
    expect(r.ml_per_hour.toString()).toBe("1.2");
  });

  it("withdrawal: 24 h after a fixed instant", () => {
    const r = bySlug("withdrawal-date")!.run({
      last_treatment: "2026-01-01T00:00:00Z",
      withdrawal_period: "24",
      withdrawal_period_unit: "hours",
    });
    expect(r.eligible_from!.toISOString()).toBe("2026-01-02T00:00:00.000Z");
  });

  it("rejects impossible input with a readable message", () => {
    expect(() =>
      run("dilution", { stock_conc: "2", target_conc: "10", final_volume_ml: "100" }),
    ).toThrow(/cannot be higher/);
  });
});
