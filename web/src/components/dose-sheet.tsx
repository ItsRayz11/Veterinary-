"use client";

import { Plus, Printer, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, Field, Select, TextInput } from "@/components/ui/forms";
import {
  MAX_ROWS,
  SHEET_KEY,
  emptyRow,
  parseSheet,
  sheetResult,
  type SheetRow,
} from "@/lib/dose-sheet";

type Unit = "kg" | "lb" | "g";

/** One weight, many medicines: the reader's own list, calculated together and printable. */
export function DoseSheet() {
  const [rows, setRows] = useState<SheetRow[]>([emptyRow("first")]);
  const [patient, setPatient] = useState("");
  const [weight, setWeight] = useState("");
  const [unit, setUnit] = useState<Unit>("kg");
  const next = useRef(0);

  useEffect(() => {
    try {
      const stored = parseSheet(localStorage.getItem(SHEET_KEY));
      // The stored list exists only in the browser, so it can be read only after the first render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (stored.length) setRows(stored);
    } catch {
      // storage is blocked: the sheet still works for this visit
    }
  }, []);

  function update(list: SheetRow[]) {
    const shown = list.length ? list : [emptyRow(`n${next.current++}`)];
    setRows(shown);
    try {
      const kept = shown.filter((r) => r.name || r.mgPerKg || r.mgPerMl);
      localStorage.setItem(SHEET_KEY, JSON.stringify(kept));
    } catch {
      // see above
    }
  }
  const edit = (id: string, change: Partial<SheetRow>) =>
    update(rows.map((r) => (r.id === id ? { ...r, ...change } : r)));

  return (
    <>
      <PrintedSheet rows={rows} patient={patient} weight={weight} unit={unit} />
      <div className="space-y-5 print:hidden">
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()} noValidate>
          <Field id="sheet-weight" label="Body weight">
            <div className="flex gap-2">
              <TextInput
                id="sheet-weight"
                inputMode="decimal"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
              />
              <div className="w-24 shrink-0">
                <Select
                  id="sheet-unit"
                  aria-label="Weight unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as Unit)}
                >
                  <option value="kg">kg</option>
                  <option value="lb">lb</option>
                  <option value="g">g</option>
                </Select>
              </div>
            </div>
          </Field>
          <Field id="sheet-patient" label="Patient (optional)">
            <TextInput
              id="sheet-patient"
              maxLength={80}
              value={patient}
              onChange={(e) => setPatient(e.target.value)}
            />
          </Field>
        </form>

        <ul aria-label="Medicines on the sheet" className="card divide-y divide-border">
          {rows.map((r, n) => {
            const result = sheetResult(r, weight, unit);
            const called = r.name.trim() || `medicine ${n + 1}`;
            return (
              <li
                key={r.id}
                className="grid break-inside-avoid grid-cols-2 items-end gap-3 p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto]"
              >
                <div className="col-span-2 md:col-span-1">
                  <Field id={`${r.id}-name`} label="Medicine">
                    <TextInput
                      id={`${r.id}-name`}
                      maxLength={120}
                      value={r.name}
                      onChange={(e) => edit(r.id, { name: e.target.value })}
                    />
                  </Field>
                </div>
                <Field id={`${r.id}-dose`} label="Dose (mg/kg)">
                  <TextInput
                    id={`${r.id}-dose`}
                    inputMode="decimal"
                    maxLength={20}
                    value={r.mgPerKg}
                    onChange={(e) => edit(r.id, { mgPerKg: e.target.value })}
                  />
                </Field>
                <Field id={`${r.id}-strength`} label="Strength (mg/mL)">
                  <TextInput
                    id={`${r.id}-strength`}
                    inputMode="decimal"
                    maxLength={20}
                    value={r.mgPerMl}
                    onChange={(e) => edit(r.id, { mgPerMl: e.target.value })}
                  />
                </Field>
                <p
                  role="status"
                  aria-label={`Result for ${called}`}
                  className="flex min-h-11 flex-col justify-center"
                >
                  {result === null ? (
                    <span className="text-sm text-muted">Needs weight and dose</span>
                  ) : "error" in result ? (
                    <span className="text-sm text-danger">{result.error}</span>
                  ) : (
                    <>
                      <span className="text-lg font-medium leading-tight">
                        {result.ml === null ? `${result.mg} mg` : `${result.ml} mL`}
                      </span>
                      {result.ml !== null && (
                        <span className="text-sm text-muted">{result.mg} mg</span>
                      )}
                    </>
                  )}
                </p>
                <button
                  type="button"
                  aria-label={`Remove ${called}`}
                  onClick={() => update(rows.filter((x) => x.id !== r.id))}
                  className="inline-flex size-11 items-center justify-center justify-self-end text-muted hover:text-text"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={rows.length >= MAX_ROWS}
            onClick={() => update([...rows, emptyRow(`n${next.current++}`)])}
          >
            <Plus size={16} aria-hidden="true" />
            Add a medicine
          </Button>
          <Button type="button" variant="secondary" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            Print
          </Button>
        </div>
      </div>
    </>
  );
}

/** Paper only: a plain table, because a printed text box cuts off a long medicine name. */
function PrintedSheet(p: { rows: SheetRow[]; patient: string; weight: string; unit: Unit }) {
  const cell = "border border-border px-2 py-1.5 text-left align-top";
  return (
    <div className="hidden space-y-3 print:block">
      <p>
        Patient: {p.patient.trim() || "____________________"} · Body weight:{" "}
        {p.weight.trim() ? `${p.weight.trim()} ${p.unit}` : "__________"} · Date: ____________
      </p>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {["Medicine", "Dose (mg/kg)", "Strength (mg/mL)", "Total (mg)", "Volume (mL)"].map(
              (h) => (
                <th key={h} className={`${cell} font-medium`}>
                  {h}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {p.rows.map((r) => {
            const result = sheetResult(r, p.weight, p.unit);
            const done = result && !("error" in result) ? result : null;
            return (
              <tr key={r.id} className="break-inside-avoid">
                <td className={`${cell} break-words`}>{r.name}</td>
                <td className={cell}>{r.mgPerKg}</td>
                <td className={cell}>{r.mgPerMl}</td>
                <td className={cell}>
                  {result && "error" in result ? result.error : (done?.mg ?? "")}
                </td>
                <td className={cell}>{done?.ml ?? ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
