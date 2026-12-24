import type { Metadata } from "next";
import Link from "next/link";
import { apiGet } from "@/lib/api";
import { SpeciesPhoto } from "@/components/ui/species-photo";
import { Breadcrumbs, EmptyState, PageHeader } from "@/components/ui/primitives";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Species",
  description: "Browse veterinary drug references by species.",
  alternates: { canonical: "/species" },
};

interface SpeciesRow {
  slug: string;
  name: string;
  parent: string | null;
}

export default async function SpeciesIndex() {
  const rows = await apiGet<SpeciesRow[]>("/species/");
  const top = rows.filter((r) => !r.parent);
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Species" }]} />
      <PageHeader
        title="Species"
        lead="Reviewed references and catalogue records by animal group."
      />
      {rows.length === 0 ? (
        <EmptyState title="No species available." />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {top.map((s) => (
            <li key={s.slug} className="card overflow-hidden">
              <Link className="block font-medium hover:text-primary" href={`/species/${s.slug}`}>
                <SpeciesPhoto
                  slug={s.slug}
                  name={s.name}
                  decorative
                  className="aspect-[4/3]"
                  sizes="(min-width: 1024px) 270px, (min-width: 640px) 33vw, 50vw"
                />
                <span className="block px-3 pt-3">{s.name}</span>
                {/* The kinds are named here and linked from the group's own page. */}
                <span className="block px-3 pb-3 text-sm font-normal text-muted">
                  {rows
                    .filter((c) => c.parent === s.slug)
                    .map((c) => c.name)
                    .join(", ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
