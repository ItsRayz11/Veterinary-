import { ArrowUpRight } from "lucide-react";

export interface Book {
  title: string;
  authors: string;
  edition: string;
  isbn: string;
  subject: string | null;
  url: string;
  note: string;
}

const isPdf = (url: string) => /\.pdf($|[?#])/i.test(url);

/** Books as rows. The whole row opens the publisher's own page; no book text is hosted here. */
export function BookList({ books }: { books: Book[] }) {
  return (
    <ul className="card divide-y divide-border overflow-hidden">
      {books.map((b) => {
        const facts = [
          b.authors,
          b.edition && `${b.edition} ed.`,
          b.isbn && `ISBN ${b.isbn}`,
          b.subject,
        ]
          .filter(Boolean)
          .join(" · ");
        const body = (
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{b.title}</span>
            {facts && <span className="block text-sm text-text-2">{facts}</span>}
            {b.note && <span className="mt-0.5 block text-sm text-muted">{b.note}</span>}
          </span>
        );
        const row = "group flex items-center gap-4 px-4 py-4 sm:px-5";
        return (
          <li key={b.url || b.title}>
            {b.url ? (
              <a
                href={b.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className={`${row} transition-colors hover:bg-surface-2 active:bg-surface-2`}
              >
                {body}
                <span className="shrink-0 text-sm font-medium text-primary">
                  {isPdf(b.url) ? "PDF" : "Read"}
                </span>
                <ArrowUpRight
                  size={18}
                  aria-hidden="true"
                  className="shrink-0 text-muted transition-[color,transform] duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                />
                <span className="sr-only">(opens another site)</span>
              </a>
            ) : (
              <div className={row}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
