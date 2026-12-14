import type { Metadata } from "next";
import Link from "next/link";
import { apiGet, type CompanyDetail } from "@/lib/api";
import { JsonLd } from "@/components/json-ld";
import { SITE_URL } from "@/lib/site";
import { StatusLine } from "@/components/status-line";
import { UnverifiedNotice } from "@/components/unverified-notice";
import { ProductTable } from "@/components/product-table";
import { IconChip } from "@/components/ui/icons";
import { Breadcrumbs, EmptyState, Section } from "@/components/ui/primitives";

// Built on first visit, then cached and rebuilt at most hourly (on-demand ISR, docs/HOSTING.md).
export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: PageProps<"/companies/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = await apiGet<CompanyDetail>(`/companies/${slug}/`);
  return {
    title: c.name,
    alternates: { canonical: `/companies/${c.slug}` },
    robots: { index: c.status.indexable ?? !c.status.is_unverified_import },
  };
}

export default async function CompanyPage({ params }: PageProps<"/companies/[slug]">) {
  const { slug } = await params;
  const c = await apiGet<CompanyDetail>(`/companies/${slug}/`);
  const generics = [...new Map(c.products.map((p) => [p.generic, p.generic_name])).entries()];

  const indexable =
    (c.status.indexable ?? !c.status.is_unverified_import) && !c.status.is_development_data;

  return (
    <div className="space-y-6">
      {indexable && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "Organization",
            name: c.name,
            url: `${SITE_URL}/companies/${c.slug}`,
            ...(c.website ? { sameAs: [c.website] } : {}),
          }}
        />
      )}
      <Breadcrumbs
        items={[{ label: "Home", href: "/" }, { label: "Companies" }, { label: c.name }]}
      />
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <IconChip category="companies" size="lg" />
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{c.name}</h1>
        </div>
        <p className="text-sm text-muted">
          {c.country}
          {c.roles.length > 0 && ` · ${c.roles.join(", ")}`}
          {c.website && (
            <>
              {" · "}
              <a
                href={c.website}
                rel="noopener noreferrer nofollow"
                target="_blank"
                className="underline"
              >
                Website
              </a>
            </>
          )}
        </p>
        <StatusLine status={c.status} />
        {c.verified_profile && <p className="text-xs text-ok">Verified company profile</p>}
        {c.description && <p className="text-sm">{c.description}</p>}
      </header>
      <UnverifiedNotice status={c.status} what="company" />

      <Section
        id="products"
        title={`Product catalogue (${c.products.length})`}
        category="medicines"
      >
        {c.products.length ? (
          <ProductTable
            products={c.products}
            caption={`Products from ${c.name}`}
            showManufacturer={false}
            showCountries
          />
        ) : (
          <EmptyState title="No products listed" />
        )}
      </Section>

      {generics.length > 0 && (
        <Section id="portfolio" title="Generic portfolio">
          <ul className="flex flex-wrap gap-2 text-sm">
            {generics.map(([slug, name]) => (
              <li key={slug}>
                <Link
                  href={`/drugs/${slug}`}
                  className="rounded-sm bg-surface-2 px-2 py-1 underline"
                >
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
