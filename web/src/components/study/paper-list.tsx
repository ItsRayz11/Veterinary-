import { ArrowUpRight } from "lucide-react";

export interface Paper {
  course: string;
  degree?: string;
  year: number;
  semester?: string;
  exam_type: string;
  url: string;
  license_note: string;
}

/**
 * Exam papers hosted by their publisher, newest first: the year, then the paper. A note that every
 * paper shares is written once above the list.
 */
export function PaperList({ papers, label }: { papers: Paper[]; label: string }) {
  const notes = new Set(papers.map((p) => p.license_note));
  const shared = notes.size === 1 ? papers[0].license_note : "";
  const degrees = new Set(papers.map((p) => p.degree ?? ""));
  return (
    <div className="space-y-2">
      {shared && <p className="text-[0.8125rem] text-muted">{shared}</p>}
      <ul aria-label={label} className="card grid overflow-hidden sm:grid-cols-2">
        {[...papers]
          .sort((a, b) => b.year - a.year)
          .map((p) => {
            const facts = [
              degrees.size > 1 && p.degree,
              p.semester,
              !shared && p.license_note,
            ].filter(Boolean);
            return (
              <li key={p.url} className="min-w-0 shadow-[0_1px_0_0_var(--border)]">
                <a
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="flex h-full min-h-14 items-center gap-3 px-3 py-2 transition-colors hover:bg-surface-2 focus-visible:-outline-offset-2 active:bg-surface-2"
                >
                  <span className="tabular w-10 shrink-0 text-[0.9375rem] font-medium text-text-2">
                    {p.year}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9375rem] font-medium leading-5">
                      {p.course.replace(/ (\S{1,3})$/, "\u00a0$1")}
                    </span>
                    {facts.length > 0 && (
                      <span className="block text-[0.8125rem] leading-[1.125rem] text-muted">
                        {facts.join(" · ")}
                      </span>
                    )}
                  </span>
                  <ArrowUpRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
                  <span className="sr-only">(opens another site)</span>
                </a>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
