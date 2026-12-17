import { DrugView, generateMetadata } from "../drug-view";

export { generateMetadata };

// Reached only through the ?country= / ?species= rewrite in next.config.ts; renders per request.
export default async function FilteredDrugPage({
  params,
  searchParams,
}: PageProps<"/drugs/[slug]/filtered">) {
  const { slug } = await params;
  return <DrugView slug={slug} sp={await searchParams} />;
}
