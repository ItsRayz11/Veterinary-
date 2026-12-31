import type { Metadata } from "next";
import { apiGet } from "@/lib/api";
import { CLASS_PHOTOS, ClassPhoto } from "@/components/ui/class-photo";
import { HelpTip } from "@/components/ui/help-tip";
import { Breadcrumbs, EmptyState } from "@/components/ui/primitives";
import { brandLine } from "@/lib/short-names";
import { LinkChips, LinkList } from "@/components/ui/visual";

// Built on first visit, then cached and rebuilt at most hourly (on-demand ISR, docs/HOSTING.md).
export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

interface ClassDetail {
  slug: string;
  name: string;
  ancestors: { slug: string; name: string }[];
  children: { slug: string; name: string }[];
  generics: {
    name: string;
    slug: string;
    drug_class: string | null;
    brands?: string[];
    brand_count?: number;
  }[];
  /** Optional: an API that has not been updated yet does not send these. */
  brand_count?: number;
  company_count?: number;
  countries?: string[];
}

export async function generateMetadata({
  params,
}: PageProps<"/classes/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = await apiGet<ClassDetail>(`/drug-classes/${slug}/`);
  return { title: c.name, alternates: { canonical: `/classes/${c.slug}` } };
}

export default async function ClassPage({ params }: PageProps<"/classes/[slug]">) {
  const { slug } = await params;
  const c = await apiGet<ClassDetail>(`/drug-classes/${slug}/`);
  const photo = CLASS_PHOTOS[c.slug];
  const facts = [
    [c.generics.length, "medicines"],
    [c.brand_count ?? 0, "brands"],
    [c.company_count ?? 0, "companies"],
    [new Set(c.countries).size, "countries"],
  ].filter(([n]) => n) as [number, string][];
  return (
    <div className="space-y-5">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Drug classes", href: "/classes" },
          ...c.ancestors.map((a) => ({ label: a.name, href: `/classes/${a.slug}` })),
          { label: c.name },
        ]}
      />
      <header className="grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="space-y-4">
          <h1 className="text-[30px] sm:text-[40px]">{c.name}</h1>
          {facts.length > 0 && (
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(4rem,1fr))] gap-x-2 gap-y-3 sm:flex sm:gap-x-6">
              {facts.map(([n, label]) => (
                <div key={label} className="flex flex-col-reverse">
                  <dt className="text-xs text-muted sm:text-sm">{label}</dt>
                  <dd className="tabular text-xl font-medium">{n.toLocaleString("en-US")}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <div className="relative">
          <ClassPhoto
            slug={c.slug}
            sizes="(min-width: 640px) 24rem, 100vw"
            priority
            className="h-32 rounded-[var(--radius-lg)] sm:aspect-[16/9] sm:h-auto"
          />
          {photo && (
            <span className="absolute bottom-2 right-2 rounded-full bg-surface">
              <HelpTip label="About this photo">
                {photo.alt}. Photo: {photo.credit}, {photo.license}.{" "}
                <a
                  href={photo.page}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  Source
                </a>
              </HelpTip>
            </span>
          )}
        </div>
      </header>
      {c.children.length > 0 && (
        <LinkChips
          label={`Groups of ${c.name.toLowerCase()}`}
          items={c.children.map((k) => ({ href: `/classes/${k.slug}`, label: k.name }))}
        />
      )}
      {c.generics.length === 0 ? (
        <EmptyState title="No drugs in this class yet." />
      ) : (
        <LinkList
          columns={2}
          collapse
          items={c.generics.map((g) => ({
            href: `/drugs/${g.slug}`,
            title: g.name,
            desc:
              [
                g.drug_class !== c.name && g.drug_class,
                brandLine(g.brands ?? [], g.brand_count, 24),
              ]
                .filter(Boolean)
                .join(" · ") || undefined,
          }))}
        />
      )}
    </div>
  );
}
