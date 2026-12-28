import type { Metadata } from "next";
import { DoseSheet } from "@/components/dose-sheet";
import { CalcArt } from "@/components/ui/calc-art";
import { HelpTip } from "@/components/ui/help-tip";
import { Breadcrumbs } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Dose sheet",
  description:
    "Enter one body weight and get the mg and mL of every medicine on your own list, then print the sheet.",
  alternates: { canonical: "/calculators/dose-sheet" },
};

export default function Page() {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Calculators", href: "/calculators" },
          { label: "Dose sheet" },
        ]}
      />
      <div className="flex items-center gap-4">
        <span className="tone-violet flex h-16 w-20 shrink-0 items-center justify-center rounded-xl bg-[var(--tone-bg)] print:hidden">
          <CalcArt slug="dose-sheet" className="h-12 w-16" />
        </span>
        <h1 className="text-[30px] sm:text-[40px]">
          Dose sheet{" "}
          <HelpTip label="About the dose sheet">
            Type the medicines you use with your own dose rates and strengths, and check them
            against the product label. The list stays in this browser for next time. The weight and
            the patient are not kept.
          </HelpTip>
        </h1>
      </div>
      <DoseSheet />
    </div>
  );
}
