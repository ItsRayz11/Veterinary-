import { describe, expect, it } from "vitest";
import { QUANTITIES, convert, readable } from "./units";

const to = (quantity: string, value: string, from: string, target: string) => {
  const q = QUANTITIES.find((x) => x.id === quantity)!;
  return readable(convert(q, from, value).find((r) => r.unit.id === target)!.value);
};

describe("unit converter", () => {
  it.each([
    ["weight", "10", "kg", "lb", "22.0462"],
    ["weight", "1", "mg", "mcg", "1000"],
    ["volume", "1", "US gal", "L", "3.78541"],
    ["temperature", "38.5", "°C", "°F", "101.3"],
    ["temperature", "-40", "°F", "°C", "-40"],
    ["temperature", "32", "°F", "°C", "0"],
    ["length", "1", "ft", "in", "12"],
    ["glucose", "100", "mg/dL", "mmol/L", "5.55074"],
    ["creatinine", "1", "mg/dL", "µmol/L", "88.4017"],
    ["urea", "20", "mg/dL", "mmol/L", "7.13929"],
    ["calcium", "2.5", "mmol/L", "mg/dL", "10.0195"],
  ])("%s: %s %s in %s units", (q, value, from, target, expected) => {
    expect(to(q, value, from, target)).toBe(expected);
  });

  it("rejects text and negative amounts, but not negative temperatures", () => {
    expect(() => to("weight", "ten", "kg", "lb")).toThrow(/number/);
    expect(() => to("weight", "-1", "kg", "lb")).toThrow(/negative/);
    expect(() => to("weight", "Infinity", "kg", "lb")).toThrow(/number/);
  });

  it("never shows an exponent", () => {
    expect(to("weight", "1", "mcg", "kg")).toBe("0.000000001");
    expect(to("weight", "2000", "kg", "mcg")).toBe("2000000000000");
  });
});
