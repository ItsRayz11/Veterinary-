import type { Metadata } from "next";
import Link from "next/link";
import { apiGet } from "@/lib/api";
import { Breadcrumbs, EmptyState, PageHeader } from "@/components/ui/primitives";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Drug classes",
  description: "Browse veterinary medicines by pharmacological class.",
  alternates: { canonical: "/classes" },
};

interface ClassRow {
  slug: string;
  name: string;
  parent: string | null;
  generic_count: number;
}

function Tree({ rows, parent }: { rows: ClassRow[]; parent: string | null }) {
  const level = rows.filter((r) => r.parent === parent);
  if (!level.length) return null;
  return (
    <ul className={parent ? "ml-4 border-l border-border" : "card divide-y divide-border p-1"}>
      {level.map((c) => (
        <li key={c.slug}>
          <Link
            className="flex min-h-11 items-center justify-between gap-4 rounded-[var(--radius-md)] px-3 py-2 transition-colors hover:bg-surface-2 active:bg-surface-2"
            href={`/classes/${c.slug}`}
          >
            <span className={parent ? "text-text-2" : "font-medium"}>{c.name}</span>
            <span className="tabular text-sm text-muted">
              {c.generic_count}
              <span className="sr-only"> generics</span>
            </span>
          </Link>
          <Tree rows={rows} parent={c.slug} />
        </li>
      ))}
    </ul>
  );
}

export default async function ClassesIndex() {
  const rows = await apiGet<ClassRow[]>("/drug-classes/");
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Drug classes" }]} />
      <PageHeader title="Drug classes" />
      {rows.length === 0 ? (
        <EmptyState title="No drug classes available yet." />
      ) : (
        <Tree rows={rows} parent={null} />
      )}
    </div>
  );
}
