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

const FAO = "Food and Agriculture Organization of the United Nations";

/** The note without what the row already says: how the book opens, and its author's full name. */
export function bookNote({ note, authors }: Pick<Book, "note" | "authors">) {
  const rest = note.replace(/^(PDF download|Full book online)\. /, "");
  return authors === "FAO" ? rest.replace(`, ${FAO}`, "") : rest;
}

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
          bookNote(b),
        ]
          .filter(Boolean)
          .join(" · ");
        const body = (
          <span className="min-w-0 flex-1">
            <span className="block text-[0.9375rem] font-medium leading-5">{b.title}</span>
            {facts && (
              <span className="block text-[0.8125rem] leading-[1.125rem] text-muted">{facts}</span>
            )}
          </span>
        );
        const row = "flex min-h-14 items-center gap-3 px-3 py-2";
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
                <span className="shrink-0 text-[0.8125rem] font-medium text-primary">
                  {isPdf(b.url) ? "PDF" : "Read"}
                </span>
                <ArrowUpRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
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
