import { DrugView, generateMetadata } from "./drug-view";

export { generateMetadata };

// Cached (ISR). Filtered addresses (?country=, ?species=) are sent to ./filtered by a rewrite in
// next.config.ts, so crawlers following the filter links do not render this page on every visit.
export const revalidate = 3600;
export function generateStaticParams() {
  return [];
}

export default async function DrugPage({ params }: PageProps<"/drugs/[slug]">) {
  const { slug } = await params;
  return <DrugView slug={slug} sp={{}} />;
}
