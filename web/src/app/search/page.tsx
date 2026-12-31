import type { Metadata } from "next";
import Link from "next/link";
import { ApiError, apiGet } from "@/lib/api";
import { SearchBox } from "@/components/search-box";
import { brandLine, ingredientLine } from "@/lib/short-names";
import { CategoryIcon, type CategoryName } from "@/components/ui/icons";
import { Alert, EmptyState } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

interface Results {
  generics: { name: string; slug: string; brands?: string[] }[];
  products: { name: string; slug: string; generic: string; manufacturer: string }[];
  companies: { name: string; slug: string }[];
  /** Optional: an API that has not been updated yet does not send it. */
  indications?: { name: string; slug: string }[];
  did_you_mean: string[];
}

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  let results: Results | null = null;
  let failed = false;
  if (q.trim().length >= 2) {
    try {
      results = await apiGet<Results>(`/search/?q=${encodeURIComponent(q)}`, 0);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      failed = true;
    }
  }
  const none =
    results &&
    !results.generics.length &&
    !results.products.length &&
    !results.companies.length &&
    !results.indications?.length;

  return (
    <div className="space-y-4">
      <h1 className="text-[30px] sm:text-[40px]">Search</h1>
      <SearchBox key={q} autoFocus={!q} initialQuery={q} />
      {failed && (
        <Alert tone="danger">Search is unavailable right now. Please try again shortly.</Alert>
      )}
      {q && !results && !failed && (
        <p className="text-sm text-muted">Type at least 2 characters.</p>
      )}
      {none && (
        <EmptyState title={`No results for “${q}”`}>
          {results!.did_you_mean.length > 0 && (
            <>
              Did you mean{" "}
              {results!.did_you_mean.map((n) => (
                <Link key={n} href={`/search?q=${encodeURIComponent(n)}`} className="underline">
                  {n}
                </Link>
              ))}
              ?
            </>
          )}
        </EmptyState>
      )}
      {results && (
        <div className="space-y-4">
          <Group
            title="Generics"
            category="medicines"
            items={results.generics.map((g) => ({
              href: `/drugs/${g.slug}`,
              main: g.name,
              sub: g.brands?.length ? `Brands: ${brandLine(g.brands)}` : undefined,
            }))}
          />
          <Group
            title="Brands"
            category="vaccines"
            items={results.products.map((p) => ({
              href: `/products/${p.slug}`,
              main: p.name,
              sub: `${ingredientLine(p.generic)} · ${p.manufacturer}`,
            }))}
          />
          <Group
            title="Companies"
            category="companies"
            items={results.companies.map((c) => ({ href: `/companies/${c.slug}`, main: c.name }))}
          />
          <Group
            title="Conditions"
            category="diseases"
            items={(results.indications ?? []).map((i) => ({
              href: `/indications/${i.slug}`,
              main: i.name,
            }))}
          />
        </div>
      )}
    </div>
  );
}

function Group({
  title,
  category,
  items,
}: {
  title: string;
  category: CategoryName;
  items: { href: string; main: string; sub?: string }[];
}) {
  if (!items.length) return null;
  return (
    <section>
      <h2 className="flex items-center gap-1.5 text-sm font-medium text-muted">
        <CategoryIcon category={category} size={16} />
        {title} <span className="text-xs">({items.length})</span>
      </h2>
      <ul className="mt-1 card divide-y divide-border">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              className="flex min-h-12 items-center px-3 py-2 hover:bg-surface-2 active:bg-surface-2"
            >
              <span className="min-w-0">
                <span className="text-[0.9375rem] font-medium leading-5">{i.main}</span>
                {i.sub && (
                  <span className="block text-[0.8125rem] leading-[1.125rem] text-muted sm:ml-2 sm:inline">
                    {i.sub}
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
