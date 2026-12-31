"use client";

import { useState } from "react";
import { Field, Select, TextInput } from "@/components/ui/forms";
import { Alert } from "@/components/ui/primitives";
import { CalcError } from "@/lib/calc/engine";
import { QUANTITIES, convert, readable } from "@/lib/calc/units";

/** One value, shown in every other unit of the same quantity. */
export function UnitConverter() {
  const [quantity, setQuantity] = useState(QUANTITIES[0]);
  const [from, setFrom] = useState(quantity.units[0].id);
  const [value, setValue] = useState("");

  let results: ReturnType<typeof convert> = [];
  let error = "";
  if (value.trim()) {
    try {
      results = convert(quantity, from, value);
    } catch (e) {
      if (!(e instanceof CalcError)) throw e;
      error = e.message;
    }
  }

  return (
    <div className="space-y-4">
      <form className="pair-grid sm:grid-cols-3" onSubmit={(e) => e.preventDefault()} noValidate>
        <div className="max-sm:col-span-full">
          <Field id="quantity" label="Quantity">
            <Select
              id="quantity"
              value={quantity.id}
              onChange={(e) => {
                const next = QUANTITIES.find((q) => q.id === e.target.value)!;
                setQuantity(next);
                setFrom(next.units[0].id);
              }}
            >
              {QUANTITIES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field id="value" label="Value">
          <TextInput
            id="value"
            inputMode={quantity.id === "temperature" ? "text" : "decimal"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
        <Field id="from" label="Unit">
          <Select id="from" value={from} onChange={(e) => setFrom(e.target.value)}>
            {quantity.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </Select>
        </Field>
      </form>
      <div aria-live="polite">
        {!value.trim() && <p className="text-sm text-muted">Enter a value to convert it.</p>}
        {error && <Alert tone="danger">{error}</Alert>}
        {results.length > 0 && (
          <dl className="card grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
            {results.map((r) => (
              <div key={r.unit.id}>
                <dt className="text-sm text-muted">{r.unit.label}</dt>
                <dd className="break-words text-2xl font-semibold">{readable(r.value)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
