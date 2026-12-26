import type { Metadata } from "next";
import { indicationList } from "@/lib/indications";
import { Breadcrumbs, EmptyState } from "@/components/ui/primitives";
import { LinkList, PageTitle } from "@/components/ui/visual";

// Cached and rebuilt at most hourly (docs/HOSTING.md).
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const rows = await indicationList();
  return {
    title: "Medicines by condition",
    description: "Veterinary medicines by the condition their published doses are for.",
    alternates: { canonical: "/indications" },
    robots: { index: rows.length > 0 },
  };
}

export default async function IndicationsPage() {
  const rows = await indicationList();
  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Conditions" }]} />
      <PageTitle
        category="diseases"
        helpLabel="About this list"
        help="Taken from the published doses on this site, each with its source. A medicine that is missing here may still be used for the condition: it has no published dose for it yet."
      >
        Medicines by condition
      </PageTitle>
      {rows.length ? (
        <LinkList
          items={rows.map((r) => ({
            href: `/indications/${r.slug}`,
            title: r.name,
            end: `${r.generic_count} ${r.generic_count === 1 ? "medicine" : "medicines"}`,
          }))}
        />
      ) : (
        <EmptyState title="No doses with a stated condition are published yet." />
      )}
    </div>
  );
}
