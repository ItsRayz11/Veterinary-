import type { Metadata } from "next";
import { BookList, type Book } from "@/components/study/book-list";
import { Breadcrumbs, EmptyState } from "@/components/ui/primitives";
import { PageTitle } from "@/components/ui/visual";
import { apiGet } from "@/lib/api";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Veterinary textbooks and references",
  description: "Veterinary textbooks and references, with authors, licences and links.",
  alternates: { canonical: "/study/books" },
};

export default async function BooksPage() {
  const books = await apiGet<Book[]>("/study/books/");
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Study", href: "/study" }, { label: "Books" }]} />
      <PageTitle category="study">Textbooks and references</PageTitle>
      <p className="text-sm text-muted">Links open the publisher&apos;s own site.</p>
      {books.length === 0 ? (
        <EmptyState title="No book references yet." />
      ) : (
        <BookList books={books} />
      )}
    </div>
  );
}
