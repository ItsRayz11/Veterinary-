import type { MetadataRoute } from "next";
import { CALCULATORS } from "@/lib/calc/registry";
import { SPECIAL_SLUGS } from "@/lib/calc/slugs";
import { SITE_URL } from "@/lib/site";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

const API_URL = process.env.API_URL ?? "http://127.0.0.1:8000";

/** Thousands of rows: at the usual 25 a page the cap below would cut them off. */
const LONG = "?page_size=1000";

interface Page<T> {
  results: T[];
  next: string | null;
}

/**
 * Reads a plain list or a paginated list (following `next`, capped) from the API. Throws when the API
 * cannot be reached, so Next keeps serving the last complete cached sitemap rather than caching a
 * partial one for an hour.
 */
async function list<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  let url: string | null = `${API_URL}/api/v1${path}`;
  for (let i = 0; url && i < 40; i++) {
    const res: Response = await fetch(url, { next: { revalidate: 3600 } });
    if (res.status >= 500) throw new Error(`Sitemap source ${path} answered ${res.status}`);
    if (!res.ok) break; // a 4xx (endpoint absent) just leaves that section out
    const data = (await res.json()) as T[] | Page<T>;
    if (Array.isArray(data)) return data;
    out.push(...data.results);
    url = data.next;
  }
  return out;
}

/** Unreviewed imports are labelled `unverified` by the API and left out, so search engines only see reviewed pages. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [
    species,
    classes,
    countries,
    generics,
    lessons,
    jobs,
    scholarships,
    companies,
    products,
    universities,
    articles,
    indications,
  ] = await Promise.all([
    list<{ slug: string }>("/species/"),
    list<{ slug: string }>("/drug-classes/"),
    list<{ iso2: string; indexable?: boolean }>("/countries/"),
    list<{ slug: string; unverified?: boolean }>(`/generics/${LONG}`),
    list<{ slug: string }>("/study/lessons/"),
    list<{ id: number }>("/listings/jobs/"),
    list<{ id: number }>("/listings/scholarships/"),
    list<{ slug: string; unverified?: boolean }>(`/companies/${LONG}`),
    list<{ slug: string; unverified?: boolean }>(`/products/${LONG}`),
    list<{ slug: string; status: { is_unverified_import?: boolean } }>("/universities/"),
    list<{ slug: string }>("/articles/"),
    list<{ slug: string }>("/indications/"),
  ]);
  const paths = [
    "/",
    "/search",
    "/calculators",
    ...SPECIAL_SLUGS.map((slug) => `/calculators/${slug}`),
    ...CALCULATORS.map((c) => `/calculators/${c.slug}`),
    "/species",
    ...species.map((s) => `/species/${s.slug}`),
    "/classes",
    ...classes.map((c) => `/classes/${c.slug}`),
    ...(indications.length ? ["/indications"] : []),
    ...indications.map((i) => `/indications/${i.slug}`),
    "/countries",
    ...countries.filter((c) => c.indexable).map((c) => `/countries/${c.iso2}`),
    "/interactions",
    "/stores",
    "/study",
    "/study/past-papers",
    "/study/calculation-test",
    "/study/abbreviations",
    "/study/lessons",
    ...lessons.map((l) => `/study/lessons/${l.slug}`),
    "/study/books",
    "/universities",
    ...universities
      .filter((u) => !u.status.is_unverified_import)
      .map((u) => `/universities/${u.slug}`),
    "/credits",
    "/blog",
    ...articles.map((a) => `/blog/${a.slug}`),
    "/jobs",
    ...jobs.map((j) => `/jobs/${j.id}`),
    "/scholarships",
    ...scholarships.map((j) => `/scholarships/${j.id}`),
    ...generics.filter((g) => !g.unverified).map((g) => `/drugs/${g.slug}`),
    ...products.filter((p) => !p.unverified).map((p) => `/products/${p.slug}`),
    ...companies.filter((c) => !c.unverified).map((c) => `/companies/${c.slug}`),
  ];
  return paths.map((p) => ({ url: `${SITE_URL}${p}` }));
}
