import { PageTitle } from "@/components/ui/visual";
import type { Metadata } from "next";
import { apiGet } from "@/lib/api";
import { Breadcrumbs, EmptyState } from "@/components/ui/primitives";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Book references",
  alternates: { canonical: "/study/books" },
};

interface Book {
  title: string;
  authors: string;
  edition: string;
  isbn: string;
  subject: string | null;
  url: string;
  note: string;
}

export default async function BooksPage() {
  const books = await apiGet<Book[]>("/study/books/");
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Study", href: "/study" }, { label: "Books" }]} />
      <PageTitle category="study">Book references</PageTitle>
      <p className="text-sm text-muted">Titles are cited only; we do not host book text.</p>
      {books.length === 0 ? (
        <EmptyState title="No book references yet." />
      ) : (
        <ul className="space-y-2">
          {books.map((b) => (
            <li key={b.title} className="card p-3 text-sm">
              <p className="font-medium">
                {b.url ? (
                  <a
                    className="text-primary underline"
                    href={b.url}
                    rel="noopener noreferrer nofollow"
                    target="_blank"
                  >
                    {b.title}
                  </a>
                ) : (
                  b.title
                )}
              </p>
              <p className="text-muted">
                {[b.authors, b.edition && `${b.edition} ed.`, b.isbn && `ISBN ${b.isbn}`, b.subject]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {b.note && <p>{b.note}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
