import type { Metadata } from "next";
import { apiGet } from "@/lib/api";
import { IconChip } from "@/components/ui/icons";
import { Breadcrumbs, EmptyState } from "@/components/ui/primitives";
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
  generics: { name: string; slug: string; drug_class: string | null }[];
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
  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Drug classes", href: "/classes" },
          ...c.ancestors.map((a) => ({ label: a.name, href: `/classes/${a.slug}` })),
          { label: c.name },
        ]}
      />
      <div className="flex items-center gap-3">
        <IconChip category="classes" size="lg" />
        <h1 className="text-[30px] sm:text-[40px]">{c.name}</h1>
      </div>
      {c.children.length > 0 && (
        <LinkChips
          label={`Groups of ${c.name.toLowerCase()}`}
          items={c.children.map((k) => ({ href: `/classes/${k.slug}`, label: k.name }))}
        />
      )}
      {c.generics.length === 0 ? (
        <EmptyState title="No reviewed drugs in this class yet." />
      ) : (
        <LinkList
          items={c.generics.map((g) => ({
            href: `/drugs/${g.slug}`,
            title: g.name,
            desc: g.drug_class && g.drug_class !== c.name ? g.drug_class : undefined,
          }))}
        />
      )}
    </div>
  );
}
