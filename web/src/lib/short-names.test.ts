import { describe, expect, it } from "vitest";
import { brandLine, ingredientLine } from "./short-names";

describe("brandLine", () => {
  it("shows the names that fit and counts the rest", () => {
    expect(brandLine(["Alpha", "Beta"])).toBe("Alpha, Beta");
    expect(brandLine(["Alpha", "Beta"], 12)).toBe("Alpha, Beta +10");
    expect(brandLine(["Alpha", "A very long brand name for pigs and poultry", "Beta"], 3)).toBe(
      "Alpha, Beta +1",
    );
  });
  it("falls back to the shortest name, never to nothing", () => {
    expect(brandLine(["A very long brand name for pigs and poultry"])).toBe(
      "A very long brand name for pigs and poultry",
    );
    expect(brandLine(["A very long brand name for pigs and poultry"], 4)).toBe("4 brands");
    expect(brandLine([])).toBe("");
  });
  it("never invents a count when the total is unknown", () => {
    expect(brandLine(["Alpha", "A very long brand name for pigs and poultry"])).toBe(
      "Alpha and more",
    );
  });
});

describe("ingredientLine", () => {
  it("keeps up to three ingredients whole", () => {
    expect(ingredientLine("A")).toBe("A");
    expect(ingredientLine("A + B + C")).toBe("A + B + C");
  });
  it("counts the others, including ones the importer already counted", () => {
    expect(ingredientLine("A + B + C + D")).toBe("A + B + 2 more");
    expect(ingredientLine("A + B + C + 8 more [08e136]")).toBe("A + B + 9 more");
    expect(ingredientLine("A + 4 more [08e136]")).toBe("A + 4 more");
  });
  it("leaves other brackets alone", () => {
    expect(ingredientLine("A [as sodium]")).toBe("A [as sodium]");
  });
});
