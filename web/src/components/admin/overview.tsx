"use client";

import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/forms";
import { apiFetch } from "@/lib/client-api";
import type { SectionKey } from "./nav";
import type { Summary } from "./admin-panel";
import { fmt } from "./tabs";

interface Attention {
  items: { severity: "danger" | "warn" | "info"; section: SectionKey; text: string }[];
  generated_at: string;
}

const DOT = { danger: "bg-danger", warn: "bg-warn", info: "bg-muted" } as const;

/** The same list the daily push digest sends; empty means nothing is waiting on a person. */
function NeedsAttention({ go }: { go: (k: SectionKey) => void }) {
  const [data, setData] = useState<Attention | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    apiFetch<Attention>("/staff/attention")
      .then((a) => live && setData(a ?? null))
      .catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, []);
  if (data === undefined) return <Skeleton className="h-16 w-full" />;
  if (data === null) return null;
  return (
    <section aria-labelledby="attention-h" className="card p-4">
      <h2 id="attention-h" className="text-sm font-semibold">
        Needs attention
      </h2>
      {data.items.length === 0 ? (
        <p className="mt-1 flex items-center gap-2 text-sm text-muted">
          <span className="size-2 shrink-0 rounded-full bg-ok" aria-hidden="true" />
          Nothing is waiting: every scheduled job ran, no imports are held and no sources are
          failing.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {data.items.map((item, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => go(item.section)}
                className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-sm hover:text-primary"
              >
                <span
                  className={`size-2 shrink-0 rounded-full ${DOT[item.severity]}`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">{item.text}</span>
                <span className="sr-only">
                  ({item.severity === "danger" ? "urgent" : "to check"})
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-muted">
        Sent each morning as a notification to staff who turned notifications on (Notifications, in
        this panel). Browser errors not seen for 14 days are closed automatically and reopen if they
        happen again.
      </p>
    </section>
  );
}

interface Auto {
  runs: { id: number; task: string; status: string; at: string; error: string }[];
  broken_sources: { id: number }[];
  data_sources: { update_available: boolean; reachable: boolean | null }[];
}

function Stat({
  label,
  value,
  go,
  tone,
  hint,
}: {
  label: string;
  value: number | string;
  go: () => void;
  tone?: "warn" | "danger";
  hint?: string;
}) {
  const color =
    tone === "danger" ? "text-danger" : tone === "warn" ? "text-warn" : "text-foreground";
  return (
    <button
      type="button"
      onClick={go}
      className="card min-w-0 p-4 text-left transition hover:border-primary focus-visible:outline-2"
    >
      <span className="block text-xs text-muted">{label}</span>
      <span className={`mt-1 block text-2xl font-semibold ${color}`}>{value}</span>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </button>
  );
}

/** Real counts only; each tile opens the exact list it counts. */
export function Overview({
  summary,
  isModerator,
  go,
  databaseUrl,
}: {
  summary: Summary | null;
  isModerator: boolean;
  go: (k: SectionKey) => void;
  databaseUrl: string;
}) {
  const [auto, setAuto] = useState<Auto | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    apiFetch<Auto>("/staff/automation")
      .then((a) => live && setAuto(a ?? null))
      .catch(() => live && setAuto(null));
    return () => {
      live = false;
    };
  }, []);

  if (!summary) return <Skeleton className="h-32 w-full" />;
  const queueTotal = Object.values(summary.review_queue).reduce((a, b) => a + b, 0);
  const failedRuns =
    auto?.runs.filter((r) => r.status !== "ok" && r.status !== "running").length ?? 0;
  const updates = auto?.data_sources.filter((d) => d.update_available).length ?? 0;
  const unreachable = auto?.data_sources.filter((d) => d.reachable === false).length ?? 0;

  return (
    <div className="space-y-5">
      <NeedsAttention go={go} />
      <section aria-label="Waiting for a person">
        <h2 className="mb-2 text-sm font-semibold">Waiting for a person</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Review queue" value={queueTotal.toLocaleString()} go={() => go("queue")} />
          {isModerator && (
            <>
              <Stat
                label="Jobs & scholarships"
                value={summary.listings_pending ?? 0}
                go={() => go("listings")}
              />
              <Stat
                label="Price submissions"
                value={summary.price_submissions_pending}
                go={() => go("prices")}
              />
              <Stat
                label="Question reports"
                value={summary.question_reports_open}
                go={() => go("reports")}
              />
            </>
          )}
        </div>
      </section>

      <section aria-label="Content, market and catalogs">
        <h2 className="mb-2 text-sm font-semibold">Content, market and catalogs</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Articles in review"
            value={summary.articles_in_review ?? 0}
            go={() => go("content")}
            hint={`${summary.articles_published ?? 0} published`}
          />
          <Stat
            label="Price records added (7 days)"
            value={summary.prices_recent_7d ?? 0}
            go={() => go("market")}
          />
          {isModerator && (
            <>
              <Stat
                label="Retailer offers to review"
                value={summary.offers_pending ?? 0}
                go={() => go("market")}
              />
              <Stat
                label="3D models and suppliers pending"
                value={(summary.catalogs_pending ?? 0) + (summary.suppliers_pending ?? 0)}
                go={() => go("catalogs")}
                hint={`${summary.leads_new ?? 0} new enquiries`}
              />
            </>
          )}
          {summary.ai_month_calls !== undefined && (
            <Stat
              label="AI calls this month"
              value={summary.ai_month_calls}
              go={() => go("ai")}
              hint={`about $${summary.ai_month_cost_usd} (estimate)`}
            />
          )}
        </div>
      </section>

      <section aria-label="Sources and automation">
        <h2 className="mb-2 text-sm font-semibold">Sources and automation</h2>
        {auto === undefined ? (
          <Skeleton className="h-20 w-full" />
        ) : auto === null ? (
          <p className="text-sm text-muted">Automation status is not available to your account.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Source updates available"
              value={updates}
              go={() => go("imports")}
              tone={updates ? "warn" : undefined}
            />
            <Stat
              label="Unreachable sources"
              value={unreachable + auto.broken_sources.length}
              go={() => go("automation")}
              tone={unreachable + auto.broken_sources.length ? "danger" : undefined}
            />
            <Stat
              label="Recent runs that failed"
              value={failedRuns}
              go={() => go("errors")}
              tone={failedRuns ? "danger" : undefined}
              hint={`of last ${auto.runs.length}`}
            />
            <Stat
              label="Last run"
              value={auto.runs[0] ? auto.runs[0].task : "none"}
              go={() => go("automation")}
              hint={auto.runs[0] ? `${auto.runs[0].status}, ${fmt(auto.runs[0].at)}` : undefined}
            />
          </div>
        )}
      </section>

      <section aria-label="Queue by record type">
        <h2 className="mb-2 text-sm font-semibold">Queue by record type</h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(summary.review_queue).map(([k, n]) => (
            <li key={k} className="card flex items-center justify-between px-3 py-2 text-sm">
              <span className="truncate">{k}</span>
              <span className="font-medium">{n.toLocaleString()}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Database editor" className="card p-4 text-sm">
        <h2 className="font-semibold">Database editor</h2>
        <p className="mt-1 text-muted">
          The page titled “Django administration” is the raw editor behind this panel. You rarely
          need it: use it to manage users or fix a single field. Sign in there with the same
          username and password as here.
        </p>
        <a
          href={databaseUrl}
          className="mt-1 inline-flex min-h-11 items-center text-primary underline"
        >
          Open the database editor
        </a>
      </section>
    </div>
  );
}
