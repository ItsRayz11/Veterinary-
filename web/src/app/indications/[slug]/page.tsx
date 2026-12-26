import type { Metadata } from "next";
import { apiGet } from "@/lib/api";
import { Breadcrumbs } from "@/components/ui/primitives";
import { LinkList, PageTitle } from "@/components/ui/visual";

// Built on first visit, then cached and rebuilt at most hourly (on-demand ISR, docs/HOSTING.md).
export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

interface IndicationDetail {
  name: string;
  slug: string;
  generics: { slug: string; name: string; drug_class: string | null; species: string[] }[];
}

export async function generateMetadata({
  params,
}: PageProps<"/indications/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const i = await apiGet<IndicationDetail>(`/indications/${slug}/`);
  return {
    title: `${i.name}: medicines with a published dose`,
    alternates: { canonical: `/indications/${i.slug}` },
  };
}

export default async function IndicationPage({ params }: PageProps<"/indications/[slug]">) {
  const { slug } = await params;
  const i = await apiGet<IndicationDetail>(`/indications/${slug}/`);
  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Conditions", href: "/indications" },
          { label: i.name },
        ]}
      />
      <PageTitle
        category="diseases"
        helpLabel="About this list"
        help="Medicines with a published dose for this condition, in alphabetical order. The order is not a recommendation."
      >
        {i.name}
      </PageTitle>
      <LinkList
        items={i.generics.map((g) => ({
          href: `/drugs/${g.slug}#dosing`,
          title: g.name,
          desc: [g.species.join(", "), g.drug_class].filter(Boolean).join(" · "),
        }))}
      />
    </div>
  );
}
