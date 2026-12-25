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
  applications?: number;
}

const size = (c: CountryRow) => c.registrations || c.applications || 0;

export default async function CountriesIndex() {
  // Longest list first; the API's own order is kept for countries without one.
  const rows = (await apiGet<CountryRow[]>("/countries/")).sort((a, b) => size(b) - size(a));
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Countries" }]} />
      <PageHeader title="Countries" />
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
                  size(c)
                    ? `${size(c).toLocaleString("en")} ${c.registrations ? "registrations" : "applications"}`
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
