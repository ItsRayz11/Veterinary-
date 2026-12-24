"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useId, useState, type CSSProperties } from "react";
import { dilution } from "@/lib/calc/engine";

/** The worked example: arithmetic on round numbers, not a recommendation for any product. */
const STOCK_PERCENT = 10;
const LITRE_ML = 1000;

/** Splits one litre with the same function the dilution calculator uses. */
export function split(target: number) {
  const { values } = dilution({
    stock_conc: STOCK_PERCENT,
    target_conc: target,
    final_volume_ml: LITRE_ML,
  });
  return { stock: Number(values.stock_volume_ml), water: Number(values.diluent_ml) };
}

/** A litre jar whose layers follow the slider: drag the strength, watch the volumes. */
export function DilutionDemo() {
  const id = useId();
  const [target, setTarget] = useState(2.5);
  const { stock, water } = split(target);

  return (
    <div className="card flex h-full flex-col gap-5 p-5 sm:p-6">
      <div>
        <h3 className="text-lg font-medium">Make one litre</h3>
        <p className="mt-1 text-sm text-muted">
          Worked example with a {STOCK_PERCENT}% stock. Drag to change the strength.
        </p>
      </div>

      <div className="flex flex-1 items-stretch gap-6">
        <div
          aria-hidden="true"
          className="jar"
          style={{ "--fill": stock / LITRE_ML } as CSSProperties}
        >
          <span className="jar-stock" />
          <span className="jar-scale" />
        </div>
        <dl className="flex min-w-0 flex-1 flex-col justify-between py-1">
          <div>
            <dt className="text-sm text-muted">Strength</dt>
            <dd className="text-[36px] leading-tight sm:text-[44px]">{target}%</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Water</dt>
            <dd className="text-xl">{water} mL</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Stock</dt>
            <dd className="text-xl text-primary">{stock} mL</dd>
          </div>
        </dl>
      </div>

      <div>
        <label htmlFor={id} className="sr-only">
          Strength wanted
        </label>
        <input
          id={id}
          type="range"
          min={0.5}
          max={STOCK_PERCENT}
          step={0.5}
          value={target}
          onChange={(e) => setTarget(Number(e.target.value))}
          aria-valuetext={`${target} percent: ${stock} millilitres of stock and ${water} millilitres of water`}
          className="slider"
        />
        <Link
          href="/calculators/dilution"
          className="group mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Use your own numbers
          <ArrowRight
            size={16}
            aria-hidden="true"
            className="transition-transform duration-150 group-hover:translate-x-0.5"
          />
        </Link>
      </div>
    </div>
  );
}
