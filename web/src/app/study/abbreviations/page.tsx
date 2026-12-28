import type { Metadata } from "next";
import { AbbreviationList } from "@/components/study/abbreviation-list";
import { Breadcrumbs } from "@/components/ui/primitives";
import { PageTitle } from "@/components/ui/visual";
import { ABBREVIATION_SOURCES } from "@/lib/abbreviations";

export const metadata: Metadata = {
  title: "Veterinary abbreviations",
  description:
    "What the abbreviations in veterinary prescriptions, records and laboratory reports mean, from BID and PRN to PCV and GDV.",
  alternates: { canonical: "/study/abbreviations" },
};

export default function AbbreviationsPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Breadcrumbs items={[{ label: "Study", href: "/study" }, { label: "Abbreviations" }]} />
      <PageTitle category="lessons">Abbreviations</PageTitle>
      <AbbreviationList />
      <p className="text-sm text-muted">
        Sources:{" "}
        {ABBREVIATION_SOURCES.map((s, i) => (
          <span key={s.url}>
            {i > 0 && ", "}
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
              {s.label}
            </a>
          </span>
        ))}
      </p>
    </div>
  );
}
