import type { Metadata } from "next";
import Link from "next/link";
import { apiGet } from "@/lib/api";
import { indicationList } from "@/lib/indications";
import { ClassPhoto } from "@/components/ui/class-photo";
import { Breadcrumbs, EmptyState, PageHeader } from "@/components/ui/primitives";
import { LinkList, RelatedResources } from "@/components/ui/visual";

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

const medicines = (n: number) => `${n} ${n === 1 ? "medicine" : "medicines"}`;

function Rows({ rows }: { rows: ClassRow[] }) {
  return (
    <LinkList
      columns={3}
      items={rows.map((c) => ({
        href: `/classes/${c.slug}`,
        title: c.name,
        desc: medicines(c.generic_count),
        lead: (
          <ClassPhoto
            slug={c.slug}
            sizes="56px"
            decorative
            className="h-11 w-14 shrink-0 rounded-lg"
          />
        ),
      }))}
    />
  );
}

export default async function ClassesIndex() {
  const [rows, conditions] = await Promise.all([
    apiGet<ClassRow[]>("/drug-classes/"),
    indicationList().catch(() => []), // only decides whether one link is shown
  ]);
  const childrenOf = (slug: string) => rows.filter((r) => r.parent === slug);
  const top = rows.filter((r) => r.parent === null);
  const groups = top.filter((r) => childrenOf(r.slug).length > 0);
  const single = top.filter((r) => childrenOf(r.slug).length === 0);
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Drug classes" }]} />
      <PageHeader title="Drug classes" />
      {conditions.length > 0 && (
        <RelatedResources
          items={[{ href: "/indications", label: "Browse by condition", category: "diseases" }]}
        />
      )}
      {rows.length === 0 ? (
        <EmptyState title="No drug classes available yet." />
      ) : (
        <>
          {groups.map((g) => (
            <section key={g.slug} aria-labelledby={`${g.slug}-h`}>
              <h2 id={`${g.slug}-h`} className="mb-1 text-lg font-medium">
                <Link
                  href={`/classes/${g.slug}`}
                  className="inline-flex min-h-11 items-center gap-2 hover:underline"
                >
                  {g.name}
                  <span className="tabular text-sm font-normal text-muted">
                    {medicines(g.generic_count)}
                  </span>
                </Link>
              </h2>
              <Rows rows={childrenOf(g.slug)} />
            </section>
          ))}
          {single.length > 0 && (
            <section aria-label="Other classes">
              {groups.length > 0 && <h2 className="mb-3 text-lg font-medium">Other classes</h2>}
              <Rows rows={single} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
