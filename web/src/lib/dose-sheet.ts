/**
 * The reader's own medicine list for the dose sheet. The list stays in this browser; the weight is
 * never stored, so one patient's weight cannot be used for the next by mistake.
 */
import { CalcError, dose_calc, showAmount } from "./calc/engine";

export interface SheetRow {
  id: string;
  name: string;
  mgPerKg: string;
  /** Empty for tablets, or when the strength is not known: only the mg are shown. */
  mgPerMl: string;
}

export const SHEET_KEY = "vetsphere-dose-sheet";
export const MAX_ROWS = 30;

export const emptyRow = (id: string): SheetRow => ({ id, name: "", mgPerKg: "", mgPerMl: "" });

/** Storage can hold anything: keep only sound rows, each with an id of its own. */
export function parseSheet(raw: string | null): SheetRow[] {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data
    .filter((x) => !!x && [x.name, x.mgPerKg, x.mgPerMl].every((v) => typeof v === "string"))
    .slice(0, MAX_ROWS)
    .map((x, i) => ({
      id: `s${i}`,
      name: x.name.slice(0, 120),
      mgPerKg: x.mgPerKg.slice(0, 20),
      mgPerMl: x.mgPerMl.slice(0, 20),
    }));
}

export type RowResult = { mg: string; ml: string | null } | { error: string } | null;

/** Null while the weight or the dose is missing. */
export function sheetResult(row: SheetRow, weight: string, unit: "kg" | "lb" | "g"): RowResult {
  if (!weight.trim() || !row.mgPerKg.trim()) return null;
  const strength = row.mgPerMl.trim();
  try {
    const { values } = dose_calc({
      weight,
      weight_unit: unit,
      dose_mg_per_kg: row.mgPerKg,
      concentration_mg_per_ml: strength || "1",
    });
    return {
      mg: showAmount(values.total_mg),
      ml: strength ? showAmount(values.volume_ml) : null,
    };
  } catch (e) {
    if (e instanceof CalcError) return { error: e.message };
    throw e;
  }
}
