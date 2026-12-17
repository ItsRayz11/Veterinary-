import { CountryView, generateMetadata } from "../country-view";

export { generateMetadata };

// Reached only through the ?page= rewrite in next.config.ts; renders per request.
export default async function PagedCountryPage({
  params,
  searchParams,
}: PageProps<"/countries/[iso2]/paged">) {
  const { iso2 } = await params;
  return <CountryView iso2={iso2} sp={await searchParams} />;
}
