"use client";

import { useMemo, useState } from "react";
import { SaveRecord } from "@/components/save-record";
import { Alert } from "@/components/ui/primitives";
import { Field, Select, TextInput } from "@/components/ui/forms";
import { CalcError, showAmount } from "@/lib/calc/engine";
import { bySlug, type FieldDef } from "@/lib/calc/registry";
import { reviewedRates } from "@/lib/calc/species-rates";

const RATES = reviewedRates();
const isOptional = (f: FieldDef) => f.kind === "number" && !!f.optional;

/** Generic UI over the pure TypeScript engine (identical results to the API via shared vectors). */
export function GenericCalculator({ slug }: { slug: string }) {
  const def = bySlug(slug)!;
  const [values, setValues] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => setValues((s) => ({ ...s, [k]: v }));

  const outcome = useMemo(() => {
    if (def.fields.some((f) => !isOptional(f) && !values[f.name]?.trim()))
      return { kind: "idle" as const };
    try {
      return { kind: "ok" as const, r: def.run(values) };
    } catch (e) {
      if (e instanceof CalcError || e instanceof Error)
        return { kind: "error" as const, message: e.message };
      throw e;
    }
  }, [def, values]);

  const outputs =
    outcome.kind === "ok" ? def.outputs.filter((o) => outcome.r.values[o.key] !== undefined) : [];

  return (
    <div className="space-y-4">
      {slug === "daily-fluid-need" && RATES.length > 0 && (
        <SpeciesRatePicker onPick={(rate) => set("ml_per_kg_per_day", rate)} />
      )}
      <form className="pair-grid sm:grid-cols-2" onSubmit={(e) => e.preventDefault()} noValidate>
        {def.fields.map((f) => (
          <div key={f.name} className={pairs(f) ? "" : "max-sm:col-span-full"}>
            <Field id={f.name} label={f.label} hint={f.hint}>
              {f.kind === "weight" ? (
                <div className="flex gap-2">
                  <TextInput
                    id={f.name}
                    inputMode="decimal"
                    value={values[f.name] ?? ""}
                    onChange={(e) => set(f.name, e.target.value)}
                  />
                  <Select
                    id={`${f.name}_unit`}
                    aria-label="Weight unit"
                    className="w-24"
                    value={values.weight_unit ?? "kg"}
                    onChange={(e) => set("weight_unit", e.target.value)}
                  >
                    <option value="kg">kg</option>
                    <option value="lb">lb</option>
                    <option value="g">g</option>
                  </Select>
                </div>
              ) : f.kind === "select" ? (
                <Select
                  id={f.name}
                  value={values[f.name] ?? ""}
                  onChange={(e) => set(f.name, e.target.value)}
                >
                  <option value="">Choose</option>
                  {f.options.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              ) : f.kind === "period" ? (
                <div className="flex gap-2">
                  <TextInput
                    id={f.name}
                    inputMode="decimal"
                    value={values[f.name] ?? ""}
                    onChange={(e) => set(f.name, e.target.value)}
                  />
                  <Select
                    id={`${f.name}_unit`}
                    aria-label={`${f.label} unit`}
                    className="w-28"
                    value={values[`${f.name}_unit`] ?? "days"}
                    onChange={(e) => set(`${f.name}_unit`, e.target.value)}
                  >
                    <option value="days">days</option>
                    <option value="hours">hours</option>
                  </Select>
                </div>
              ) : (
                <TextInput
                  id={f.name}
                  type={f.kind === "datetime" ? "datetime-local" : "text"}
                  inputMode={f.kind === "number" ? "decimal" : undefined}
                  value={values[f.name] ?? ""}
                  onChange={(e) => set(f.name, e.target.value)}
                />
              )}
            </Field>
          </div>
        ))}
      </form>

      <div aria-live="polite" className="space-y-3">
        {outcome.kind === "idle" && (
          <p className="text-sm text-muted">
            {def.fields.some(isOptional)
              ? "Fill in the fields to calculate."
              : "Fill in every field to calculate."}
          </p>
        )}
        {outcome.kind === "error" && <Alert tone="danger">{outcome.message}</Alert>}
        {outcome.kind === "ok" && (
          <div className="space-y-3 card p-4">
            {outcome.r.warnings.map((w) => (
              <Alert key={w} tone="warn" title="Check before administering">
                {w}
              </Alert>
            ))}
            <dl className="pair-grid sm:grid-cols-2">
              {outputs.map((o) => (
                <div key={o.key}>
                  <dt className="text-sm text-muted">{o.label}</dt>
                  <dd className="text-2xl font-semibold">
                    {showAmount(outcome.r.values[o.key], o.places ?? 2)} {o.unit}
                  </dd>
                </div>
              ))}
              {outcome.r.eligible_from && (
                <div className="col-span-2">
                  <dt className="text-sm text-muted">Earliest release</dt>
                  <dd className="text-2xl font-semibold">
                    {outcome.r.eligible_from.toLocaleString()}
                  </dd>
                </div>
              )}
            </dl>
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">Formula and steps</summary>
              <p className="mt-2 font-mono text-xs">{outcome.r.formula}</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                {outcome.r.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              {def.source && (
                <p className="mt-2">
                  Formula from{" "}
                  <a
                    href={def.source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    {def.source.label}
                  </a>
                </p>
              )}
              <p className="mt-2 text-muted">
                Displayed values are rounded; the calculation uses exact decimals.
              </p>
            </details>
          </div>
        )}
        {outcome.kind === "ok" && (
          <SaveRecord
            draft={{
              kind: slug.includes("withdrawal") ? "withdrawal" : "calculation",
              title: def.title,
              details: [
                ...def.fields
                  .filter((f) => values[f.name]?.trim())
                  .map((f): [string, string] => [
                    f.label,
                    [
                      f.kind === "select"
                        ? f.options.find(([value]) => value === values[f.name])?.[1]
                        : values[f.name],
                      f.kind === "weight" && (values.weight_unit ?? "kg"),
                      f.kind === "period" && (values[`${f.name}_unit`] ?? "days"),
                    ]
                      .filter(Boolean)
                      .join(" "),
                  ]),
                ...outputs.map((o): [string, string] => [
                  o.label,
                  `${showAmount(outcome.r.values[o.key], o.places ?? 2)} ${o.unit}`,
                ]),
                ...(outcome.r.eligible_from
                  ? [
                      ["Earliest release", outcome.r.eligible_from.toLocaleString()] as [
                        string,
                        string,
                      ],
                    ]
                  : []),
              ],
            }}
          />
        )}
      </div>
    </div>
  );
}

/** Phones put two short number fields side by side; a long label or a unit menu needs the full row. */
const pairs = (f: FieldDef) => f.kind === "number" && f.label.length <= 20;

/** Fills the fluid rate with the published figure for the animal; the field stays editable. */
function SpeciesRatePicker({ onPick }: { onPick: (rate: string) => void }) {
  const [id, setId] = useState("");
  const row = RATES.find((r) => r.id === id);
  return (
    <Field id="animal" label="Animal">
      <Select
        id="animal"
        value={id}
        onChange={(e) => {
          setId(e.target.value);
          const next = RATES.find((r) => r.id === e.target.value);
          if (next) onPick(next.min);
        }}
      >
        <option value="">Choose an animal</option>
        {RATES.map((r) => (
          <option key={r.id} value={r.id}>
            {r.label}
          </option>
        ))}
      </Select>
      {row && (
        <p className="text-sm text-muted">
          Maintenance {row.max ? `${row.min} to ${row.max}` : row.min} mL/kg/day,{" "}
          <a href={row.url} target="_blank" rel="noopener noreferrer" className="underline">
            {row.source}
          </a>
        </p>
      )}
    </Field>
  );
}
