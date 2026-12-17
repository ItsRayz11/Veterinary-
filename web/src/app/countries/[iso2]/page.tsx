import { CountryView, generateMetadata } from "./country-view";

export { generateMetadata };

// Cached (ISR). ?page=N addresses go to ./paged through a rewrite in next.config.ts.
export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}

export default async function CountryPage({ params }: PageProps<"/countries/[iso2]">) {
  const { iso2 } = await params;
  return <CountryView iso2={iso2} sp={{}} />;
}
