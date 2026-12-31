"use client";

import { useMemo, useState } from "react";
import {
  CalcError,
  dose_calc,
  percent_to_mg_per_ml,
  showAmount,
  toKg,
  type CalcResult,
} from "@/lib/calc/engine";
import { MedicinePicker } from "@/components/medicine-picker";
import { SaveRecord } from "@/components/save-record";
import { Alert } from "@/components/ui/primitives";
import { doseLabel, toMg, type DosingDose } from "@/lib/dosing";

interface Props {
  presetDose?: string;
  presetDoseMax?: string;
  presetLabel?: string;
}

const input = "neo-inset h-11 w-full rounded-lg border border-border px-3 text-base";

export function DoseCalculator({ presetDose = "", presetDoseMax = "", presetLabel = "" }: Props) {
  const [weight, setWeight] = useState("");
  const [unit, setUnit] = useState<"kg" | "lb">("kg");
  const [dose, setDose] = useState(presetDose);
  const [concMode, setConcMode] = useState<"mgml" | "percent">("mgml");
  const [conc, setConc] = useState("");
  const [maxDose, setMaxDose] = useState("");
  const [high, setHigh] = useState(presetDoseMax); // top of a reviewed range, for the second result
  const [medicine, setMedicine] = useState("");
  const [animal, setAnimal] = useState("");
  const [chosen, setChosen] = useState<DosingDose | null>(null);

  function applyDose(d: DosingDose | null) {
    const low = d && toMg(d.dose_min, d.dose_unit);
    setChosen(low ? d : null);
    setDose(low ?? "");
    setHigh((d && toMg(d.dose_max, d.dose_unit)) ?? "");
    setMaxDose((d && toMg(d.max_single_dose, d.max_single_dose_unit)) ?? "");
  }

  const outcome = useMemo(() => {
    if (!weight || !dose) return { kind: "idle" as const };
    try {
      if (!conc) {
        // Tablets, or a strength not known yet: the amount of active ingredient is still useful.
        const kg = toKg(weight, unit);
        const mg = [dose, high].filter(Boolean).map((rate) => {
          const r = dose_calc({
            weight,
            weight_unit: unit,
            dose_mg_per_kg: rate,
            concentration_mg_per_ml: "1",
            max_dose_mg: maxDose || null,
          });
          return { total: r.values.total_mg, warnings: r.warnings };
        });
        return { kind: "mg" as const, kg, mg };
      }
      const mgPerMl =
        concMode === "percent"
          ? percent_to_mg_per_ml({ percent: conc }).values.mg_per_ml.toString()
          : conc;
      const run = (rate: string) =>
        dose_calc({
          weight,
          weight_unit: unit,
          dose_mg_per_kg: rate,
          concentration_mg_per_ml: mgPerMl,
          max_dose_mg: maxDose || null,
        });
      return {
        kind: "ok" as const,
        r: run(dose),
        top: high && Number(high) > Number(dose) ? run(high) : null,
      };
    } catch (e) {
      if (e instanceof CalcError) return { kind: "error" as const, message: e.message };
      throw e;
    }
  }, [weight, unit, dose, high, concMode, conc, maxDose]);

  return (
    <div className="space-y-4">
      {presetLabel && (
        <Alert tone="info" title="Dose prefilled from a link">
          {presetLabel}: {presetDose}
          {presetDoseMax && presetDoseMax !== presetDose ? `–${presetDoseMax}` : ""} mg/kg
        </Alert>
      )}
      <MedicinePicker
        onMedicine={setMedicine}
        onAnimal={setAnimal}
        onDose={applyDose}
        onProduct={(p) => {
          setConcMode("mgml");
          setConc(p?.mg_per_ml ?? "");
        }}
      />
      <form className="pair-grid sm:grid-cols-2" onSubmit={(e) => e.preventDefault()} noValidate>
        <div>
          <label htmlFor="w" className="text-sm font-medium">
            Body weight
          </label>
          <div className="flex gap-2">
            <input
              id="w"
              inputMode="decimal"
              className={input}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
            <select
              aria-label="Weight unit"
              className="neo-inset h-11 rounded-lg border border-border px-2"
              value={unit}
              onChange={(e) => setUnit(e.target.value as "kg" | "lb")}
            >
              <option value="kg">kg</option>
              <option value="lb">lb</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="d" className="text-sm font-medium">
            Dose rate (mg/kg)
          </label>
          <input
            id="d"
            inputMode="decimal"
            className={input}
            value={dose}
            onChange={(e) => {
              setDose(e.target.value);
              setHigh(""); // a typed rate replaces the reviewed range
              setChosen(null);
            }}
          />
        </div>
        <div className="max-sm:col-span-full">
          <label htmlFor="c" className="text-sm font-medium">
            Product concentration
          </label>
          <div className="flex gap-2">
            <input
              id="c"
              inputMode="decimal"
              className={input}
              value={conc}
              onChange={(e) => setConc(e.target.value)}
            />
            <select
              aria-label="Concentration unit"
              className="neo-inset h-11 rounded-lg border border-border px-2"
              value={concMode}
              onChange={(e) => setConcMode(e.target.value as "mgml" | "percent")}
            >
              <option value="mgml">mg/mL</option>
              <option value="percent">% (w/v)</option>
            </select>
          </div>
          <p className="mt-1 text-xs text-muted">Read from the product label.</p>
        </div>
        <div className="max-sm:col-span-full">
          <label htmlFor="m" className="text-sm font-medium">
            Maximum dose in mg (optional)
          </label>
          <input
            id="m"
            inputMode="decimal"
            className={input}
            value={maxDose}
            onChange={(e) => setMaxDose(e.target.value)}
          />
        </div>
      </form>

      <div aria-live="polite" className="space-y-3">
        {outcome.kind === "error" && <Alert tone="danger">{outcome.message}</Alert>}
        {outcome.kind === "ok" && <Result r={outcome.r} top={outcome.top} />}
        {outcome.kind === "mg" && (
          <div className="space-y-3 card p-4">
            {[...new Set(outcome.mg.flatMap((m) => m.warnings))].map((w) => (
              <Alert key={w} tone="warn" title="Check before administering">
                {w}
              </Alert>
            ))}
            <p className="text-sm text-muted">Total active ingredient</p>
            <p className="text-2xl font-semibold">
              {range(outcome.mg.map((m) => showAmount(m.total, 2)))} mg
            </p>
            <p className="text-sm text-muted">Add the product concentration to get mL.</p>
          </div>
        )}
        {(outcome.kind === "ok" || outcome.kind === "mg") && (
          <SaveRecord
            draft={{
              kind: "dose",
              title: medicine ? `${medicine} dose` : "Dose",
              species: chosen?.species ?? (animal || undefined),
              weight: `${weight} ${unit}`,
              details: [
                ["Dose rate", chosen ? doseLabel(chosen) : `${dose} mg/kg`],
                ...(outcome.kind === "ok"
                  ? ([
                      ["Concentration", `${conc} ${concMode === "mgml" ? "mg/mL" : "% (w/v)"}`],
                      ["Total", `${both(outcome, "total_mg")} mg`],
                      ["Volume", `${both(outcome, "volume_ml")} mL`],
                    ] as [string, string][])
                  : ([["Total", `${range(outcome.mg.map((m) => showAmount(m.total, 2)))} mg`]] as [
                      string,
                      string,
                    ][])),
              ],
            }}
          />
        )}
        {outcome.kind === "idle" && (
          <p className="text-sm text-muted">
            Choose a medicine or type the dose rate, then enter the weight.
          </p>
        )}
      </div>
    </div>
  );
}

const range = (values: string[]) => [...new Set(values)].join(" to ");

const both = (o: { r: CalcResult; top: CalcResult | null }, key: string) =>
  range([o.r, o.top].filter((x) => x !== null).map((x) => showAmount(x.values[key], 2)));

function Result({ r, top }: { r: CalcResult; top: CalcResult | null }) {
  const warnings = [...new Set([...r.warnings, ...(top?.warnings ?? [])])];
  return (
    <div className="space-y-3 card p-4">
      {warnings.map((w) => (
        <Alert key={w} tone="warn" title="Check before administering">
          {w}
        </Alert>
      ))}
      <dl className="pair-grid sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted">Total active ingredient</dt>
          <dd className="text-2xl font-semibold">{both({ r, top }, "total_mg")} mg</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Volume to administer</dt>
          <dd className="text-2xl font-semibold">{both({ r, top }, "volume_ml")} mL</dd>
        </div>
      </dl>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Formula and steps</summary>
        <p className="mt-2 font-mono text-xs">{r.formula}</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          {[...new Set([...r.steps, ...(top?.steps ?? [])])].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <p className="mt-2 text-muted">
          Displayed values are rounded; the calculation uses exact decimals.
        </p>
      </details>
    </div>
  );
}
