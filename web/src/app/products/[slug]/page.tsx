import type { Metadata } from "next";
import Link from "next/link";
import { apiGet, type Prices, type ProductDetail } from "@/lib/api";
import { JsonLd } from "@/components/json-ld";
import { SITE_URL } from "@/lib/site";
import { parseStated } from "@/lib/stated";
import { SourcesList } from "@/components/sources-list";
import { PriceTrends } from "@/components/price-trends";
import { PriceComparison, RetailerOffers } from "@/components/market-prices";
import { PriceSubmitForm } from "@/components/price-submit-form";
import { StatedFacts } from "@/components/stated-facts";
import { StatusLine } from "@/components/status-line";
import { ProvenanceList } from "@/components/official-listing";
import { ProductArt } from "@/components/ui/product-art";
import { MetadataBadge } from "@/components/ui/visual";
import { Breadcrumbs, DataTable, EmptyState, Section, td } from "@/components/ui/primitives";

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

  const stated = parseStated(p.description);
  const hasStated = stated.composition.length + stated.facts.length > 0;
  const hasStructured = p.ingredients.length + p.packs.length > 0;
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
          <h1 className="text-[30px] sm:text-[40px]">{p.brand_name}</h1>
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
          <div className="flex flex-wrap items-center gap-1">
            {p.listing_kind === "application" && <MetadataBadge>Application</MetadataBadge>}
            <StatusLine status={p.status} what="product" listingKind={p.listing_kind} />
          </div>
          {p.packs.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {[...new Set(p.packs.map((k) => k.form))].map((f) => (
                <MetadataBadge key={f}>{f}</MetadataBadge>
              ))}
            </div>
          )}
        </div>
      </header>

      <Section id="composition" title="Composition and presentations" category="medicines">
        {!hasStructured && !hasStated && (
          <EmptyState title="Strength and pack sizes are not recorded yet." />
        )}
        {hasStated && <StatedFacts stated={stated} />}
        {hasStructured && (
          <div className={`grid gap-4 sm:grid-cols-2 ${hasStated ? "mt-4" : ""}`}>
            {p.ingredients.length > 0 && (
              <DataTable
                caption="Active ingredients and strengths"
                columns={["Ingredient", "Strength"]}
              >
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
            )}
            {p.packs.length > 0 && (
              <DataTable caption="Available forms and pack sizes" columns={["Form", "Pack size"]}>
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
            )}
          </div>
        )}
      </Section>

      <Section id="availability" title="Country availability" category="countries">
        {p.registrations.length ? (
          <DataTable
            caption="Registrations by country"
            columns={["Country", "Registration no.", "Status"]}
          >
            <tbody>
              {p.registrations.map((r) => (
                <tr key={`${r.country}-${r.number}`}>
                  <th scope="row" className={td}>
                    {r.country}
                  </th>
                  <td className={td}>{r.number}</td>
                  <td className={td}>
                    {p.listing_kind === "application" ? "Application" : r.status}{" "}
                    <StatusLine
                      status={r.record_status}
                      what="registration record"
                      listingKind={p.listing_kind}
                    />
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
          <DataTable
            caption="Withdrawal periods by country, species and commodity"
            columns={["Country", "Species", "Commodity", "Route", "Period"]}
          >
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
                    {w.duration_value} {w.duration_unit}{" "}
                    <StatusLine status={w.status} what="withdrawal period" />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <EmptyState title="No withdrawal period recorded. Use the product label." />
        )}
      </Section>

      <Section id="prices" title="Prices" category="reference">
        {prices.current.length ? (
          <>
            <DataTable
              caption="Latest published price per pack"
              columns={["Pack", "Type", "Price", "Location", "Source", "Last checked"]}
            >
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
          <EmptyState title="No price recorded yet" />
        )}
        <PriceTrends analytics={prices.analytics} />
        <div className="mt-3">
          <PriceSubmitForm slug={p.slug} current={prices.current} />
        </div>
      </Section>

      {prices.current.length > 0 && (
        <Section id="compare" title="Compare prices by country" category="countries">
          <PriceComparison slug={p.slug} />
        </Section>
      )}

      <Section id="retailers" title="Where to buy" category="companies">
        <RetailerOffers slug={p.slug} />
      </Section>

      <Section id="sources" title="Sources" category="regulatory">
        <SourcesList sources={p.sources} />
      </Section>
    </div>
  );
}
