import type { Metadata } from "next";
import { Breadcrumbs } from "@/components/ui/primitives";
import { CalculatorCard, PageTitle } from "@/components/ui/visual";
import { CALCULATOR_GROUPS } from "@/lib/calc/registry";

export const metadata: Metadata = {
  title: "Calculators",
  description:
    "Veterinary dose, fluid, infusion, potassium, transfusion, energy, body surface area and withdrawal calculators, a printable dose sheet and a unit converter.",
  alternates: { canonical: "/calculators" },
};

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
      {CALCULATOR_GROUPS.map((g) => (
        <section key={g.title} aria-label={g.title} className="space-y-3 pt-2">
          <h2 className="text-lg font-medium">{g.title}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((c) => (
              <li key={c.slug}>
                <CalculatorCard
                  href={`/calculators/${c.slug}`}
                  slug={c.slug}
                  title={c.title}
                  desc={c.description}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
