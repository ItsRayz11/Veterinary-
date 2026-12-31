import { LinkList, PageTitle } from "@/components/ui/visual";
import type { Metadata } from "next";
import { apiGet } from "@/lib/api";
import { Breadcrumbs, EmptyState } from "@/components/ui/primitives";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Lessons",
  alternates: { canonical: "/study/lessons" },
};

interface LessonRow {
  slug: string;
  title: string;
  topic: string;
  subject: string;
}

export default async function LessonsPage() {
  const rows = await apiGet<LessonRow[]>("/study/lessons/");
  const bySubject = new Map<string, LessonRow[]>();
  for (const r of rows) bySubject.set(r.subject, [...(bySubject.get(r.subject) ?? []), r]);
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Study", href: "/study" }, { label: "Lessons" }]} />
      <PageTitle category="lessons">Lessons</PageTitle>
      {rows.length === 0 ? (
        <EmptyState title="No lessons yet.">Lessons appear here as they are published.</EmptyState>
      ) : (
        [...bySubject.entries()].map(([subject, items]) => (
          <section key={subject} aria-label={subject} className="space-y-2">
            <h2 className="text-lg font-medium">{subject}</h2>
            <LinkList
              columns={2}
              items={items.map((l) => ({
                href: `/study/lessons/${l.slug}`,
                title: l.title,
                desc: l.topic,
              }))}
            />
          </section>
        ))
      )}
    </div>
  );
}
