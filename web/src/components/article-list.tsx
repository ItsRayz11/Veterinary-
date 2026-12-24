"use client";

import Link from "next/link";
import { useState } from "react";
import { articleDate, type ArticleSummary } from "@/lib/content";
import { ArticleThumb } from "./article-image";

const meta = (a: ArticleSummary) => [articleDate(a.published_at), a.category].filter(Boolean);
const PAGE = 13;

/** The article index: newest story large, the rest as a grid. Filtering happens in the browser, so
 *  the page itself stays one cached copy for everyone. */
export function ArticleList({ articles }: { articles: ArticleSummary[] }) {
  const [category, setCategory] = useState("");
  const [shown, setShown] = useState(PAGE);
  const categories = [...new Set(articles.map((a) => a.category).filter(Boolean))].sort();
  const all = category ? articles.filter((a) => a.category === category) : articles;
  const [lead, ...rest] = all.slice(0, shown);
  return (
    <div className="space-y-6">
      {categories.length > 1 && (
        <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
          {["", ...categories].map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => {
                setCategory(c);
                setShown(PAGE);
              }}
              className={`min-h-11 rounded-[var(--radius-md)] border px-4 text-sm ${category === c ? "border-primary font-medium text-primary" : "border-border text-text-2 hover:bg-surface-2"}`}
            >
              {c || "All"}
            </button>
          ))}
        </div>
      )}
      <article>
        <Link
          href={`/blog/${lead.slug}`}
          className={`group grid gap-4 sm:gap-6 ${lead.image ? "md:grid-cols-2 md:items-center" : ""}`}
        >
          {lead.image && (
            <ArticleThumb
              image={lead.image}
              priority
              sizes="(min-width: 768px) 560px, 100vw"
              className="aspect-[3/2] rounded-[var(--radius-lg)]"
            />
          )}
          <span className="block min-w-0">
            <span className="text-sm text-muted">{meta(lead).join(" · ")}</span>
            <h2 className="mt-1 break-words text-xl font-medium leading-snug group-hover:text-primary sm:text-2xl">
              {lead.title}
            </h2>
            {lead.excerpt && (
              <span className="mt-2 block max-w-prose text-[15px] leading-relaxed text-text-2">
                {lead.excerpt}
              </span>
            )}
          </span>
        </Link>
      </article>
      {rest.length > 0 && (
        <ul className="grid gap-x-6 border-t border-border sm:grid-cols-2 sm:gap-y-8 sm:pt-8 lg:grid-cols-3">
          {rest.map((a) => (
            <li key={a.slug} className="border-b border-border sm:border-0">
              {/* Phone: a row with a small photo. Larger screens: photo above the text. */}
              <Link href={`/blog/${a.slug}`} className="group flex gap-4 py-4 sm:block sm:py-0">
                {a.image && (
                  <ArticleThumb
                    image={a.image}
                    sizes="(min-width: 1024px) 360px, (min-width: 640px) 45vw, 96px"
                    className="order-last size-24 shrink-0 rounded-[var(--radius-md)] sm:mb-3 sm:aspect-[3/2] sm:size-auto"
                  />
                )}
                <span className="block min-w-0 flex-1">
                  <span className="text-xs text-muted">{meta(a).join(" · ")}</span>
                  <h2 className="mt-1 break-words text-base font-medium leading-snug group-hover:text-primary">
                    {a.title}
                  </h2>
                  {a.excerpt && (
                    <span className="mt-1 line-clamp-2 text-sm text-text-2 sm:line-clamp-3">
                      {a.excerpt}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {all.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE - 1)}
          className="min-h-11 rounded-[var(--radius-md)] border border-border px-4 text-sm font-medium hover:bg-surface-2"
        >
          Show more articles
        </button>
      )}
    </div>
  );
}
