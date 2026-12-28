import type { Metadata } from "next";
import { DoseCalculator } from "@/components/dose-calculator";
import { CalcArt } from "@/components/ui/calc-art";
import { HelpTip } from "@/components/ui/help-tip";
import { Breadcrumbs } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Dose calculator",
  description: "Calculate total mg and mL from body weight, mg/kg dose and product concentration.",
  alternates: { canonical: "/calculators/dose-calculator" },
};

const num = (v: string | string[] | undefined) =>
  typeof v === "string" && /^\d+(\.\d+)?$/.test(v) ? v : "";

/** The dose calculator. `sp` holds the presets from a drug page link; empty on the cached page. */
export function DoseView({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const label = typeof sp.label === "string" ? sp.label.slice(0, 120) : "";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Calculators", href: "/calculators" },
          { label: "Dose" },
        ]}
      />
      <div className="flex items-center gap-4">
        <span className="tone-teal flex h-16 w-20 shrink-0 items-center justify-center rounded-xl bg-[var(--tone-bg)]">
          <CalcArt slug="dose-calculator" className="h-12 w-16" />
        </span>
        <h1 className="text-[30px] sm:text-[40px]">
          Dose calculator{" "}
          <HelpTip label="About the dose calculator">
            Turns body weight, a dose rate and the product strength into total mg and mL. It does
            not choose a drug or a dose; check them against the source and the product label.
          </HelpTip>
        </h1>
      </div>
      <DoseCalculator
        presetDose={num(sp.dose)}
        presetDoseMax={num(sp.dose_max)}
        presetLabel={num(sp.dose) ? label : ""}
      />
    </div>
  );
}
