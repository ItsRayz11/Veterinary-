import type { Metadata } from "next";
import { apiGet } from "@/lib/api";
import type { PastPaper } from "@/components/study/types";
import { Breadcrumbs, EmptyState } from "@/components/ui/primitives";
import { PaperList } from "@/components/study/paper-list";
import { PageTitle } from "@/components/ui/visual";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = { title: "Past papers" };

export default async function PastPapersPage() {
  const papers = await apiGet<PastPaper[]>("/study/past-papers/");
  // One section per exam, in the order the API lists them.
  const exams = new Map<string, PastPaper[]>();
  for (const p of papers) {
    const key = JSON.stringify([p.exam_type, p.university]);
    exams.set(key, [...(exams.get(key) ?? []), p]);
  }
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Study", href: "/study" }, { label: "Past papers" }]} />
      <PageTitle category="papers" help="Each paper opens on its publisher's own site.">
        Past papers
      </PageTitle>
      {papers.length === 0 ? (
        <EmptyState title="No past papers indexed yet.">
          Entries are added only with a legal source link and licence note.
        </EmptyState>
      ) : (
        [...exams].map(([key, list]) => {
          const { exam_type, university } = list[0];
          return (
            <section key={key} className="space-y-1">
              <h2 className="text-lg font-medium">{exam_type || university}</h2>
              {exam_type && <p className="text-sm text-text-2">{university}</p>}
              <PaperList papers={list} label={`${exam_type || university} papers`} />
            </section>
          );
        })
      )}
    </div>
  );
}
