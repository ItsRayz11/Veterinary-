import type { Metadata } from "next";
import Link from "next/link";
import { apiGet, type Prices, type ProductDetail } from "@/lib/api";
import { JsonLd } from "@/components/json-ld";
import { SITE_URL } from "@/lib/site";
import { SourcesList } from "@/components/sources-list";
import { PriceTrends } from "@/components/price-trends";
import { PriceComparison, RetailerOffers } from "@/components/market-prices";
import { PriceSubmitForm } from "@/components/price-submit-form";
import { StatusLine } from "@/components/status-line";
import { UnverifiedNotice } from "@/components/unverified-notice";
import { OfficialListingNotice, ProvenanceList } from "@/components/official-listing";
import { ProductArt } from "@/components/ui/product-art";
import { MetadataBadge } from "@/components/ui/visual";
import { Breadcrumbs, DataTable, EmptyState, Section, td, th } from "@/components/ui/primitives";

// Built on first visit, then cached and rebuilt at most hourly (on-demand ISR, docs/HOSTING.md).
export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await apiGet<ProductDetail>(`/products/${slug}/`);
  return {
    title: `${p.brand_name} (${p.generic_name})`,
    alternates: { canonical: `/products/${p.slug}` },
    robots: { index: p.status.indexable ?? !p.status.is_unverified_import },
  };
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const { slug } = await params;
  const p = await apiGet<ProductDetail>(`/products/${slug}/`);
  const prices = await apiGet<Prices>(`/products/${slug}/prices/`);

  const indexable =
    (p.status.indexable ?? !p.status.is_unverified_import) && !p.status.is_development_data;

  return (
    <div className="space-y-6">
      {indexable && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "Drug",
            name: p.brand_name,
            url: `${SITE_URL}/products/${p.slug}`,
            nonProprietaryName: p.generic_name,
            manufacturer: { "@type": "Organization", name: p.manufacturer.name },
          }}
        />
      )}
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: p.generic_name, href: `/drugs/${p.generic}` },
          { label: p.brand_name },
        ]}
      />
      <header className="flex items-start gap-4">
        <ProductArt forms={p.packs.map((k) => k.form)} />
        <div className="min-w-0 space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{p.brand_name}</h1>
          <p className="text-sm text-muted">
            <Link href={`/drugs/${p.generic}`} className="underline">
              {p.generic_name}
            </Link>{" "}
            by{" "}
            <Link href={`/companies/${p.manufacturer.slug}`} className="underline">
              {p.manufacturer.name}
            </Link>
            {p.marketing_holder && ` · Marketing authorisation holder: ${p.marketing_holder}`}
          </p>
          <StatusLine status={p.status} />
          {p.packs.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {[...new Set(p.packs.map((k) => k.form))].map((f) => (
                <MetadataBadge key={f}>{f}</MetadataBadge>
              ))}
            </div>
          )}
        </div>
      </header>
      <UnverifiedNotice status={p.status} what="product" />
      <OfficialListingNotice status={p.status} listingKind={p.listing_kind} what="product" />

      <Section id="composition" title="Composition and presentations" category="medicines">
        <div className="grid gap-4 sm:grid-cols-2">
          <DataTable caption="Active ingredients and strengths">
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Ingredient
                </th>
                <th scope="col" className={th}>
                  Strength
                </th>
              </tr>
            </thead>
            <tbody>
              {p.ingredients.map((i) => (
                <tr key={i.name}>
                  <th scope="row" className={td}>
                    {i.name}
                  </th>
                  <td className={td}>
                    {i.strength} {i.unit}
                    {i.per && ` per ${i.per_value === "1" ? "" : `${i.per_value} `}${i.per}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <DataTable caption="Available forms and pack sizes">
            <thead>
              <tr>
                <th scope="col" className={th}>
                  Form
                </th>
                <th scope="col" className={th}>
                  Pack size
                </th>
              </tr>
            </thead>
            <tbody>
              {p.packs.map((k) => (
                <tr key={`${k.form}-${k.size}-${k.unit}`}>
                  <th scope="row" className={td}>
                    {k.form}
                  </th>
                  <td className={td}>
                    {k.size} {k.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      </Section>

      <Section id="availability" title="Country availability" category="countries">
        {p.registrations.length ? (
          <DataTable caption="Registrations by country">
            <thead>
              <tr>
                {["Country", "Registration no.", "Status", "Record"].map((h) => (
                  <th key={h} scope="col" className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.registrations.map((r) => (
                <tr key={`${r.country}-${r.number}`}>
                  <th scope="row" className={td}>
                    {r.country}
                  </th>
                  <td className={td}>{r.number}</td>
                  <td className={td}>
                    {p.listing_kind === "application" ? "Application (not approved)" : r.status}
                  </td>
                  <td className={td}>
                    <StatusLine status={r.record_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <EmptyState title="No registration records" />
        )}
        <ProvenanceList
          items={p.registrations.flatMap((r) => (r.provenance ? [r.provenance] : []))}
        />
      </Section>

      <Section id="withdrawal" title="Withdrawal periods" category="regulatory">
        {p.withdrawal_periods.length ? (
          <DataTable caption="Withdrawal periods by country, species and commodity">
            <thead>
              <tr>
                {["Country", "Species", "Commodity", "Route", "Period", "Status"].map((h) => (
                  <th key={h} scope="col" className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.withdrawal_periods.map((w) => (
                <tr key={`${w.country}-${w.species}-${w.commodity}-${w.route}`}>
                  <th scope="row" className={td}>
                    {w.country}
                  </th>
                  <td className={td}>{w.species}</td>
                  <td className={td}>{w.commodity}</td>
                  <td className={td}>{w.route}</td>
                  <td className={td}>
                    {w.duration_value} {w.duration_unit}
                  </td>
                  <td className={td}>
                    <StatusLine status={w.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <EmptyState title="Verified withdrawal information is currently unavailable.">
            Withdrawal periods are shown only when confirmed by a regulator or a veterinary
            reviewer, and are specific to country, species and commodity.
          </EmptyState>
        )}
      </Section>

      <Section id="prices" title="Prices" category="reference">
        {prices.current.length ? (
          <>
            <DataTable caption="Latest published price per pack">
              <thead>
                <tr>
                  {["Pack", "Type", "Price", "Location", "Source", "Last checked"].map((h) => (
                    <th key={h} scope="col" className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {prices.current.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" className={td}>
                      {r.pack}
                    </th>
                    <td className={td}>{r.price_type.replace("_", " ")}</td>
                    <td className={td}>
                      {r.currency} {r.amount}
                    </td>
                    <td className={td}>
                      {[r.city, r.region, r.country].filter(Boolean).join(", ")}
                    </td>
                    <td className={td}>
                      {r.source ? r.source.title : "User submitted, moderated"}
                    </td>
                    <td className={td}>{r.last_verified?.slice(0, 10) ?? r.observed_on}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
            <p className="mt-2 text-xs text-muted">{prices.note}</p>
          </>
        ) : (
          <EmptyState title="No verified price information yet">
            Prices are shown only with a source or after moderation.
          </EmptyState>
        )}
        <PriceTrends analytics={prices.analytics} />
        <div className="mt-3">
          <PriceSubmitForm slug={p.slug} current={prices.current} />
        </div>
      </Section>

      <Section id="compare" title="Compare prices by country" category="countries">
        <PriceComparison slug={p.slug} />
      </Section>

      <Section id="retailers" title="Where to buy" category="companies">
        <RetailerOffers slug={p.slug} />
      </Section>

      <Section id="sources" title="Sources" category="regulatory">
        <SourcesList sources={p.sources} />
      </Section>
    </div>
  );
}
