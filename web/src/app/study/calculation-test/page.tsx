import type { Metadata } from "next";
import { CalculationTest } from "@/components/study/calculation-test";
import { HelpTip } from "@/components/ui/help-tip";
import { Breadcrumbs } from "@/components/ui/primitives";
import { PageTitle } from "@/components/ui/visual";

export const metadata: Metadata = {
  title: "Calculation mock test",
  description:
    "A timed veterinary calculation test with worked answers: dose volume, dilution, infusion and drip rates.",
  alternates: { canonical: "/study/calculation-test" },
};

export default function CalculationTestPage() {
  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={[{ label: "Study", href: "/study" }, { label: "Calculation mock test" }]}
      />
      <PageTitle category="mocktests">Calculation mock test</PageTitle>
      <p className="flex items-center gap-1 text-text-2">
        Round your answers to two decimals.
        <HelpTip label="About this test">
          New numbers every time, invented for practice. They are not doses of any medicine.
        </HelpTip>
      </p>
      <CalculationTest />
    </div>
  );
}
