import type { Metadata } from "next";
import { BookList, type Book } from "@/components/study/book-list";
import { StudyHub } from "@/components/study/study-hub";
import type { Subject } from "@/components/study/types";
import type { CategoryName } from "@/components/ui/icons";
import { CalculatorCard, FeatureCard, PageTitle, SectionHeader } from "@/components/ui/visual";
import { apiList } from "@/lib/api";
import { CALCULATORS } from "@/lib/calc/registry";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Study",
  description: "Free veterinary textbooks, practice calculators and revision tools.",
  alternates: { canonical: "/study" },
};

/** Books shown here before the "All books" link. */
const TOP_BOOKS = 4;

/** The calculators students are asked to do by hand most often come first in the registry. */
const PRACTICE = CALCULATORS.slice(0, 4);

export default async function StudyPage() {
  const [books, subjects, lessons, flashcards, papers] = await Promise.all([
    apiList<Book>("/study/books/"),
    apiList<Subject>("/study/subjects/"),
    apiList<unknown>("/study/lessons/"),
    apiList<unknown>("/study/flashcards/"),
    apiList<unknown>("/study/past-papers/"),
  ]);
  const tools: { href: string; title: string; category: CategoryName; ready: boolean }[] = [
    {
      href: "/study/lessons",
      title: "Lessons",
      category: "lessons",
      ready: lessons.length > 0,
    },
    {
      href: "/study/flashcards",
      title: "Flashcards",
      category: "mocktests",
      ready: flashcards.length > 0,
    },
    {
      href: "/study/past-papers",
      title: "Past papers",
      category: "papers",
      ready: papers.length > 0,
    },
  ];
  const ready = tools.filter((t) => t.ready);
  const waiting = [
    ...(subjects.length ? [] : ["mock exams"]),
    ...tools.filter((t) => !t.ready).map((t) => t.title.toLowerCase()),
  ];

  return (
    <div className="space-y-10 sm:space-y-12">
      <header className="space-y-2">
        <PageTitle category="study">Study</PageTitle>
        <p className="max-w-xl text-text-2">
          Free textbooks, calculations to practise, and revision tools built only from reviewed
          material.
        </p>
      </header>

      {books.length > 0 && (
        <section aria-labelledby="books-h">
          <SectionHeader
            id="books-h"
            title="Free to read online"
            action={
              books.length > TOP_BOOKS
                ? { href: "/study/books", label: `All ${books.length} books` }
                : undefined
            }
          />
          <BookList books={books.slice(0, TOP_BOOKS)} />
        </section>
      )}

      <StudyHub subjects={subjects} />

      {ready.length > 0 && (
        <section aria-labelledby="revise-h">
          <SectionHeader id="revise-h" title="Revise" />
          <ul className="grid gap-2 sm:grid-cols-3 sm:gap-3">
            {ready.map((t) => (
              <li key={t.href}>
                <FeatureCard layout="row" href={t.href} category={t.category} title={t.title} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="practice-h" className="settle">
        <SectionHeader
          id="practice-h"
          title="Practise calculations"
          action={{ href: "/calculators", label: "All calculators" }}
        />
        <ul className="grid gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
          {PRACTICE.map((c) => (
            <li key={c.slug}>
              <CalculatorCard href={`/calculators/${c.slug}`} slug={c.slug} title={c.title} />
            </li>
          ))}
        </ul>
      </section>

      {waiting.length > 0 && (
        <p className="border-t border-border pt-5 text-sm text-muted">
          In preparation: {waiting.join(", ")}. They open once reviewed, sourced material is ready.
        </p>
      )}
    </div>
  );
}
