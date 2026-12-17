import { UniversitiesView, metadata } from "../universities-view";

export { metadata };

// Reached only through the ?country= rewrite in next.config.ts; renders per request.
export default async function UniversitiesByCountry({
  searchParams,
}: PageProps<"/universities/by-country">) {
  return <UniversitiesView sp={await searchParams} />;
}
