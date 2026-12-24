import type { Metadata } from "next";
import { apiGet } from "@/lib/api";
import { Flag } from "@/components/ui/flag";
import { Breadcrumbs, EmptyState, PageHeader } from "@/components/ui/primitives";
import { FeatureCard } from "@/components/ui/visual";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Countries",
  description: "Registered veterinary products by country.",
  alternates: { canonical: "/countries" },
};

interface CountryRow {
  iso2: string;
  name: string;
  registrations?: number;
}

export default async function CountriesIndex() {
  // Countries with a product list first; the API's own order is kept within each group.
  const rows = (await apiGet<CountryRow[]>("/countries/")).sort(
    (a, b) => Number(!!b.registrations) - Number(!!a.registrations),
  );
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Countries" }]} />
      <PageHeader
        title="Countries"
        lead="Catalogue records by country. Imported entries are labelled until reviewed."
      />
      {rows.length === 0 ? (
        <EmptyState title="No countries available." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {rows.map((c) => (
            <li key={c.iso2}>
              <FeatureCard
                layout="row"
                href={`/countries/${c.iso2}`}
                category="countries"
                title={c.name}
                desc={
                  c.registrations
                    ? `${c.registrations.toLocaleString("en")} registrations`
                    : "Product list in preparation"
                }
                lead={<Flag iso2={c.iso2} className="h-10 w-14" />}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
