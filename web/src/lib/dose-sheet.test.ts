import { describe, expect, it } from "vitest";
import { MAX_ROWS, emptyRow, parseSheet, sheetResult } from "./dose-sheet";

const row = { id: "a", name: "Fixturol", mgPerKg: "5", mgPerMl: "100" };

describe("dose sheet", () => {
  it("gives mg and mL, and only mg without a strength", () => {
    expect(sheetResult(row, "400", "kg")).toEqual({ mg: "2000.00", ml: "20.00" });
    expect(sheetResult({ ...row, mgPerMl: "" }, "400", "kg")).toEqual({ mg: "2000.00", ml: null });
  });

  it("shows the dose of a 20 g animal instead of 0.00", () => {
    const tiny = { ...row, mgPerKg: "0.1", mgPerMl: "10" };
    expect(sheetResult(tiny, "20", "g")).toEqual({ mg: "0.002", ml: "0.0002" });
  });

  it("waits for the weight and the dose, and reports bad input", () => {
    expect(sheetResult(row, "", "kg")).toBeNull();
    expect(sheetResult(emptyRow("x"), "400", "kg")).toBeNull();
    expect(sheetResult({ ...row, mgPerKg: "five" }, "400", "kg")).toEqual({
      error: "Dose rate must be a number.",
    });
    expect(sheetResult(row, "5000", "kg")).toHaveProperty("error");
  });

  it("reads back only sound rows", () => {
    expect(parseSheet("nonsense")).toEqual([]);
    expect(parseSheet("{}")).toEqual([]);
    expect(parseSheet(JSON.stringify([null, { name: 5 }, row]))).toEqual([{ ...row, id: "s0" }]);
    expect(parseSheet(JSON.stringify(Array(99).fill(row)))).toHaveLength(MAX_ROWS);
  });
});
