import { DoseView, metadata } from "../dose-view";

export { metadata };

// Reached only through the ?dose= rewrite in next.config.ts; renders per request.
export default async function PresetDosePage({
  searchParams,
}: PageProps<"/calculators/dose-calculator/preset">) {
  return <DoseView sp={await searchParams} />;
}
