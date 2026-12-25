import { describe, expect, it } from "vitest";
import { doseLabel, toMg, type DosingDose } from "./dosing";

const dose: DosingDose = {
  id: 1,
  species: "dog",
  species_name: "Dog",
  indication: null,
  route: "PO",
  country: "US",
  dose_min: "2.0000",
  dose_max: "4.0000",
  dose_unit: "mg/kg",
  interval_hours: "12.00",
  max_single_dose: null,
  max_single_dose_unit: null,
  product: null,
  product_name: null,
  sources: [],
};

describe("dosing", () => {
  it("converts masses exactly and refuses anything that is not a mass", () => {
    expect(toMg("200", "mcg/kg")).toBe("0.2");
    expect(toMg("1.5", "g")).toBe("1500");
    expect(toMg("100", "IU/kg")).toBeNull();
    expect(toMg(null, "mg")).toBeNull();
  });
  it("describes a dose in one line", () => {
    expect(doseLabel(dose)).toBe("2 to 4 mg/kg PO, every 12 h, US");
    expect(doseLabel({ ...dose, dose_max: "2", interval_hours: null })).toBe("2 mg/kg PO, US");
  });
});
