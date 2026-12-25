import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/ui/primitives";
import { CalculatorCard, PageTitle } from "@/components/ui/visual";
import { CALCULATORS } from "@/lib/calc/registry";

export const metadata: Metadata = {
  title: "Calculators",
  description: "Veterinary dose, dilution, fluid, infusion, flock and withdrawal calculators.",
  alternates: { canonical: "/calculators" },
};

const ALL = [
  {
    href: "/calculators/dose-calculator",
    slug: "dose-calculator",
    title: "Dose",
    desc: "mg/kg to total mg and mL",
  },
  ...CALCULATORS.map((c) => ({
    href: `/calculators/${c.slug}`,
    slug: c.slug,
    title: c.title,
    desc: c.description,
  })),
];

export default function CalculatorsIndex() {
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Calculators" }]} />
      <PageTitle
        category="calculators"
        helpLabel="About the calculators"
        help="Exact arithmetic on the values you enter. Check every result against the product label."
      >
        Calculators
      </PageTitle>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ALL.map((c) => (
          <li key={c.href}>
            <CalculatorCard href={c.href} slug={c.slug} title={c.title} desc={c.desc} />
          </li>
        ))}
      </ul>
    </div>
  );
}
