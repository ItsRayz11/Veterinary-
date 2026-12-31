import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { HelpTip } from "@/components/ui/help-tip";
import { IconChip } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import { FUNDING, LABELS, LEVELS, jobType, label, type Kind, type Listing } from "@/lib/listings";

function badges(l: Listing): string[] {
  const parts =
    l.kind === "jobs" ? [jobType(l.job_type)] : [label(LEVELS, l.level), label(FUNDING, l.funding)];
  return parts.filter(Boolean);
}

export function ListingIndex({ kind, items }: { kind: Kind; items: Listing[] }) {
  const L = LABELS[kind];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[30px] sm:text-[40px]">{L.plural}</h1>
        <Link
          className="neo inline-flex min-h-11 items-center rounded-[var(--radius-md)] px-4 text-sm font-medium text-primary"
          href={L.newPath}
        >
          Post a {L.singular}
        </Link>
      </div>
      <p className="text-sm text-muted">
        Never pay to apply. Confirm the details with the employer or provider.{" "}
        <HelpTip label="Where listings come from">
          Listings come from users, checked by a moderator, or are collected automatically from
          official notices.
        </HelpTip>
      </p>
      {items.length === 0 ? (
        <EmptyState title={`No ${L.plural.toLowerCase()} are listed right now.`}>
          Approved listings appear here until their closing date.
        </EmptyState>
      ) : (
        <ul className="card divide-y divide-border overflow-hidden">
          {items.map((l) => (
            <li key={l.id}>
              <Link
                href={`/${kind}/${l.id}`}
                className="flex min-h-14 items-center gap-3 px-3 py-2 transition-colors hover:bg-surface-2 focus-visible:-outline-offset-2 active:bg-surface-2"
              >
                <IconChip category={kind === "jobs" ? "jobs" : "scholarships"} />
                <span className="min-w-0 flex-1 break-words">
                  <span className="block text-[0.9375rem] font-medium leading-5">{l.title}</span>
                  <span className="block text-[0.8125rem] leading-[1.125rem] text-muted">
                    {[
                      l.organization,
                      [l.city, l.country_name].filter(Boolean).join(", "),
                      ...badges(l),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    {l.closes_on && (
                      <span className="whitespace-nowrap font-medium text-warn">
                        {" "}
                        · Closes {l.closes_on}
                      </span>
                    )}
                  </span>
                </span>
                <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
