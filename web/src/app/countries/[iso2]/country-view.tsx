import { AdSlot } from "@/components/ads";
import type { Metadata } from "next";
import Link from "next/link";
import { apiGet, type Brand, type Page, type UniversityBrief } from "@/lib/api";
import { ProductTable } from "@/components/product-table";
import { Alert, Breadcrumbs } from "@/components/ui/primitives";
import type { CategoryName } from "@/components/ui/icons";
import { CountryHero, FeatureCard } from "@/components/ui/visual";

interface CountryDetail {
  iso2: string;
  name: string;
  currency: string;
  regulator: string;
  /** All products listed for the country; `products` holds one page of them. */
  product_count: number;
  page: number;
  pages: number;
  products: Brand[];
  coverage?: { indexable: boolean; registrations: number; blockers: string[] };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ iso2: string }>;
}): Promise<Metadata> {
  const { iso2 } = await params;
  const c = await apiGet<CountryDetail>(`/countries/${iso2}/`);
  return {
    title: `Veterinary products in ${c.name}`,
    description: c.product_count
      ? `${c.product_count} veterinary products listed for ${c.name}${
          c.regulator ? `, with regulator ${c.regulator}` : ""
        }. Imported entries are labelled until reviewed.`
      : `The veterinary product list for ${c.name} is in preparation.`,
    alternates: { canonical: `/countries/${c.iso2}` },
    robots: { index: c.coverage?.indexable ?? false },
  };
}

/** Offered while a country has no product list: pages that do not depend on one. */
const ANY_COUNTRY: { href: string; title: string; desc: string; category: CategoryName }[] = [
  {
    href: "/classes",
    title: "Drugs by class",
    desc: "Generics and their sources",
    category: "classes",
  },
  {
    href: "/calculators",
    title: "Calculators",
    desc: "Dose, dilution, fluids",
    category: "calculators",
  },
  { href: "/species", title: "Species", desc: "Drugs by animal", category: "species" },
];

/** The country page body. `sp` holds ?page; empty on the cached first page. */
export async function CountryView({
  iso2,
  sp,
}: {
  iso2: string;
  sp: Record<string, string | string[] | undefined>;
}) {
  const raw = Number(Array.isArray(sp.page) ? sp.page[0] : sp.page);
  const wanted = Number.isInteger(raw) && raw > 1 ? raw : 1;
  // The API pages the list and answers its last page when `wanted` is past the end.
  const c = await apiGet<CountryDetail>(
    `/countries/${iso2}/${wanted > 1 ? `?page=${wanted}` : ""}`,
  );
  const { page, pages } = c;
  const universities = await apiGet<Page<UniversityBrief>>(
    `/universities/?country=${c.iso2}`,
  ).catch(() => null);
  const href = (n: number) => `/countries/${c.iso2}?page=${n}`;
  return (
    <div className="space-y-4">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Countries", href: "/countries" },
          { label: c.name },
        ]}
      />
      <CountryHero
        iso2={c.iso2}
        name={c.name}
        regulator={c.regulator || undefined}
        currency={c.currency || undefined}
        productCount={c.product_count}
        universityCount={universities?.count}
      />
      {c.products.some((p) => p.status.is_unverified_import) && (
        <Alert tone="warn" title="Some entries are imported, not reviewed">
          Entries marked &ldquo;Imported, not reviewed&rdquo; come from the regulator&apos;s public
          lists of applications. They are not confirmed registrations and have not been checked by a
          reviewer.
        </Alert>
      )}
      {c.coverage && !c.coverage.indexable && c.products.length > 0 && (
        <Alert tone="info" title="This country collection is still being built">
          Entries come from {c.regulator || "the national regulator"}&apos;s public data and are not
          clinically reviewed. The collection is not yet complete, so it is kept out of search
          engines until it is.
        </Alert>
      )}
      {c.products.length === 0 ? (
        <section aria-labelledby="prep-h" className="space-y-4 pt-2">
          <div className="max-w-xl space-y-1">
            <h2 id="prep-h" className="text-lg font-medium">
              Product list in preparation
            </h2>
            <p className="text-sm text-muted">
              Products for {c.name} are listed once their registrations come from an official source
              we are allowed to use. These work for every country today:
            </p>
          </div>
          <ul className="grid gap-2 sm:grid-cols-3 sm:gap-3">
            {ANY_COUNTRY.map((t) => (
              <li key={t.href}>
                <FeatureCard layout="row" {...t} />
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <ProductTable
            products={c.products}
            onePageOf={pages > 1 ? c.product_count : 0}
            caption={`Products listed for ${c.name}`}
          />
          {pages > 1 && (
            <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
              {page > 1 ? (
                <Link
                  className="neo inline-flex min-h-11 items-center rounded-[var(--radius-md)] px-4"
                  href={href(page - 1)}
                  rel="prev"
                >
                  Previous
                </Link>
              ) : (
                <span />
              )}
              <span aria-live="polite">
                Page {page} of {pages}
              </span>
              {page < pages ? (
                <Link
                  className="neo inline-flex min-h-11 items-center rounded-[var(--radius-md)] px-4"
                  href={href(page + 1)}
                  rel="next"
                >
                  Next
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
          <AdSlot zone="directory" />
        </>
      )}
    </div>
  );
}
