import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GenericCalculator } from "@/components/generic-calculator";
import { CalcArt } from "@/components/ui/calc-art";
import { HelpTip } from "@/components/ui/help-tip";
import { Breadcrumbs } from "@/components/ui/primitives";
import { CALCULATORS, bySlug } from "@/lib/calc/registry";

export const dynamicParams = false;

export function generateStaticParams() {
  return CALCULATORS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/calculators/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const def = bySlug(slug);
  if (!def) return {};
  return {
    title: def.title,
    description: def.description,
    alternates: { canonical: `/calculators/${def.slug}` },
  };
}

export default async function CalculatorPage({ params }: PageProps<"/calculators/[slug]">) {
  const { slug } = await params;
  const def = bySlug(slug);
  if (!def) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Calculators", href: "/calculators" },
          { label: def.title },
        ]}
      />
      <div className="flex items-center gap-4">
        <span className="tone-violet flex h-16 w-20 shrink-0 items-center justify-center rounded-xl bg-[var(--tone-bg)]">
          <CalcArt slug={def.slug} className="h-12 w-16" />
        </span>
        <div>
          <h1 className="text-[30px] sm:text-[40px]">
            {def.title}{" "}
            <HelpTip label={`About ${def.title.toLowerCase()}`}>
              {def.description} It works only with the values you enter; check them against the
              product label.
            </HelpTip>
          </h1>
        </div>
      </div>
      <GenericCalculator slug={def.slug} />
    </div>
  );
}
