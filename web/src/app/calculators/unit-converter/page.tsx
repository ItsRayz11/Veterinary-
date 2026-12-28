import type { Metadata } from "next";
import { UnitConverter } from "@/components/unit-converter";
import { CalcArt } from "@/components/ui/calc-art";
import { HelpTip } from "@/components/ui/help-tip";
import { Breadcrumbs } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Unit converter",
  description:
    "Convert veterinary weights, volumes, temperatures, lengths and laboratory values such as glucose and creatinine.",
  alternates: { canonical: "/calculators/unit-converter" },
};

export default function Page() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Calculators", href: "/calculators" },
          { label: "Unit converter" },
        ]}
      />
      <div className="flex items-center gap-4">
        <span className="tone-violet flex h-16 w-20 shrink-0 items-center justify-center rounded-xl bg-[var(--tone-bg)] print:hidden">
          <CalcArt slug="unit-converter" className="h-12 w-16" />
        </span>
        <h1 className="text-[30px] sm:text-[40px]">
          Unit converter{" "}
          <HelpTip label="About the unit converter">
            Results show six significant digits. Laboratory units are converted with the molar mass
            of each substance.
          </HelpTip>
        </h1>
      </div>
      <UnitConverter />
    </div>
  );
}
