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
import { Composition } from "@/components/stated-facts";
import { ProductPhotos } from "@/components/product-photos";
import { AlternativeBrands } from "@/components/alternatives";
import { SaveButton } from "@/components/save-button";
import { ShopPrices } from "@/components/shop-prices";
import { StatusLine } from "@/components/status-line";
import { ProvenanceList } from "@/components/official-listing";
import { HelpTip } from "@/components/ui/help-tip";
import { ProductArt } from "@/components/ui/product-art";
import { MetadataBadge, RelatedResources } from "@/components/ui/visual";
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
  const hasComposition =
    stated.composition.length + stated.facts.length + p.ingredients.length + p.packs.length > 0;
  const statements = p.withdrawal_statements ?? [];
  const labels = p.labels ?? [];
  const pictured = labels.find((l) => l.photos.length > 0);
  // Where the label can be read when its withdrawal wording is not on this page.
  const documents = labels.length
    ? labels.map((l) => ({ url: l.url, name: `Official label (${l.country})` }))
    : stated.spc
      ? [{ url: stated.spc, name: "Summary of product characteristics (PDF)" }]
      : [];
  const doseSpecies = p.reference?.dose_species ?? [];
  const safetyNotes = p.reference?.safety_notes ?? 0;
  const hasPrices =
    prices.current.length + (prices.shops?.length ?? 0) + (prices.similar?.length ?? 0) > 0;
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
      <header
        className={`flex items-start gap-4 ${pictured ? "flex-col sm:flex-row sm:gap-6" : ""}`}
      >
        {pictured ? (
          <ProductPhotos
            name={p.brand_name}
            photos={pictured.photos}
            credit={pictured.photo_credit}
            source={pictured.url}
            forms={p.packs.map((k) => k.form)}
          />
        ) : (
          <ProductArt forms={p.packs.map((k) => k.form)} />
        )}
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
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {p.listing_kind === "application" && <MetadataBadge>Application</MetadataBadge>}
            <StatusLine status={p.status} what="product" listingKind={p.listing_kind} />
            <SaveButton
              item={{ kind: "products", slug: p.slug, name: p.brand_name, note: p.generic_name }}
            />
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
      {doseSpecies.length + safetyNotes > 0 && (
        <RelatedResources
          items={[
            ...(doseSpecies.length
              ? [
                  {
                    href: `/drugs/${p.generic}#dosing`,
                    label: `${p.generic_name} doses: ${doseSpecies.join(", ")}`,
                    category: "calculators" as const,
                  },
                ]
              : []),
            ...(safetyNotes
              ? [
                  {
                    href: `/drugs/${p.generic}#safety`,
                    label: `${p.generic_name} safety (${safetyNotes})`,
                    category: "diseases" as const,
                  },
                ]
              : []),
          ]}
        />
      )}

      <Section id="composition" title="Composition and presentations" category="medicines">
        {hasComposition ? (
          <Composition product={p} stated={stated} />
        ) : (
          <EmptyState title="Strength and pack sizes are not recorded yet." />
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
          <EmptyState title={`Made by ${p.manufacturer.name} (${p.manufacturer.country}).`}>
            The official registers this site reads do not list this product.
          </EmptyState>
        )}
        <ProvenanceList
          items={p.registrations.flatMap((r) => (r.provenance ? [r.provenance] : []))}
        />
      </Section>

      <Section id="withdrawal" title="Withdrawal periods" category="regulatory">
        {p.withdrawal_periods.length > 0 && (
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
        )}
        {statements.map((w) => (
          <figure key={w.country} className="card mt-3 p-4 first:mt-0">
            <figcaption className="flex items-center gap-1 text-sm text-muted">
              Label in {w.country}
              <HelpTip label="About this text">
                Copied word for word from the official label and checked by a veterinarian. It
                applies to this country and this product only.
              </HelpTip>
            </figcaption>
            <blockquote cite={w.url} className="mt-2 whitespace-pre-line leading-relaxed">
              {w.text}
            </blockquote>
            <a
              href={w.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="mt-2 inline-flex min-h-11 items-center text-sm underline"
            >
              Open the official label
            </a>
          </figure>
        ))}
        {p.withdrawal_periods.length + statements.length === 0 &&
          (documents.length ? (
            <EmptyState title="The withdrawal period is in the official document:">
              {documents.map((d) => (
                <a
                  key={d.url}
                  href={d.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="mr-4 inline-flex min-h-11 items-center underline"
                >
                  {d.name}
                </a>
              ))}
            </EmptyState>
          ) : (
            <EmptyState title="This site does not have the official label of this product yet.">
              Follow the withdrawal period printed on the pack.
            </EmptyState>
          ))}
      </Section>

      {p.alternatives && p.alternatives.items.length > 0 && (
        <Section id="alternatives" title="Alternative brands" category="medicines">
          <AlternativeBrands
            data={p.alternatives}
            generic={p.generic}
            genericName={p.generic_name}
          />
        </Section>
      )}

      <Section id="prices" title="Prices" category="reference">
        <ShopPrices prices={prices} generic={p.generic_name} />
        {prices.current.length > 0 && (
          <div className="mt-4 first:mt-0">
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
          </div>
        )}
        {!hasPrices && <EmptyState title="No price found online yet." />}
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
