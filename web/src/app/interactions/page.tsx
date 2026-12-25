import { PageTitle } from "@/components/ui/visual";
import type { Metadata } from "next";
import { InteractionChecker } from "@/components/interaction-checker";
import { Breadcrumbs } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Drug interaction checker",
  description: "Check documented interactions between veterinary drugs.",
  alternates: { canonical: "/interactions" },
};

export default function InteractionsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Interactions" }]} />
      <PageTitle
        category="interactions"
        helpLabel="About the interaction checker"
        help="Shows documented interactions that have been reviewed. If none is found, the combination has not been proven safe."
      >
        Interaction Checker
      </PageTitle>
      <InteractionChecker />
    </div>
  );
}
