"use client";

import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/forms";
import { apiFetch } from "@/lib/client-api";
import type { SectionKey } from "./nav";
import type { Summary } from "./admin-panel";
import { HelpTip } from "@/components/ui/help-tip";
import { modelName, taskName, words } from "./labels";
import { CountTile, TILES } from "./parts";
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
    <section aria-labelledby="attention-h" className="card px-3 py-2">
      <h2 id="attention-h" className="text-sm font-semibold">
        Needs attention{" "}
        <HelpTip label="About Needs attention">
          Sent each morning as a notification to staff who turned notifications on (Notifications,
          in this panel). Browser errors not seen for 14 days are closed automatically and reopen if
          they happen again.
        </HelpTip>
      </h2>
      {data.items.length === 0 ? (
        <p className="mt-1 flex items-center gap-2 text-sm text-muted">
          <span className="size-2 shrink-0 rounded-full bg-ok" aria-hidden="true" />
          Nothing is waiting: every scheduled job ran, no imports are held and no sources are
          failing.
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-border">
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
                <span className="min-w-0 flex-1">
                  {item.text.replace(/^[a-z-]+(?= (?:failed|has not run))/, taskName)}
                </span>
                <span className="sr-only">
                  ({item.severity === "danger" ? "urgent" : "to check"})
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface Auto {
  runs: { id: number; task: string; status: string; at: string; error: string }[];
  broken_sources: { id: number }[];
  data_sources: { update_available: boolean; reachable: boolean | null }[];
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
    <div className="space-y-4">
      <NeedsAttention go={go} />
      <section aria-label="Waiting for a person">
        <h2 className="mb-1.5 text-sm font-semibold">Waiting for a person</h2>
        <div className={TILES}>
          <CountTile label="Review queue" value={queueTotal} onClick={() => go("queue")} />
          {isModerator && (
            <>
              <CountTile
                label="Jobs & scholarships"
                value={summary.listings_pending ?? 0}
                onClick={() => go("listings")}
              />
              <CountTile
                label="Price submissions"
                value={summary.price_submissions_pending}
                onClick={() => go("prices")}
              />
              <CountTile
                label="Question reports"
                value={summary.question_reports_open}
                onClick={() => go("reports")}
              />
            </>
          )}
        </div>
      </section>

      <section aria-label="Content, market and catalogs">
        <h2 className="mb-1.5 text-sm font-semibold">Content, market and catalogs</h2>
        <div className={TILES}>
          <CountTile
            label="Articles in review"
            value={summary.articles_in_review ?? 0}
            onClick={() => go("content")}
            hint={`${summary.articles_published ?? 0} published`}
          />
          <CountTile
            label="Prices added, 7 days"
            value={summary.prices_recent_7d ?? 0}
            onClick={() => go("market")}
          />
          {isModerator && (
            <>
              <CountTile
                label="Retailer offers"
                value={summary.offers_pending ?? 0}
                onClick={() => go("market")}
              />
              <CountTile
                label="3D models, suppliers"
                value={(summary.catalogs_pending ?? 0) + (summary.suppliers_pending ?? 0)}
                onClick={() => go("catalogs")}
                hint={`${summary.leads_new ?? 0} new enquiries`}
              />
            </>
          )}
          {summary.ai_month_calls !== undefined && (
            <CountTile
              label="AI calls this month"
              value={summary.ai_month_calls}
              onClick={() => go("ai")}
              hint={`about $${summary.ai_month_cost_usd}`}
            />
          )}
        </div>
      </section>

      <section aria-label="Sources and automation">
        <h2 className="mb-1.5 text-sm font-semibold">Sources and automation</h2>
        {auto === undefined ? (
          <Skeleton className="h-20 w-full" />
        ) : auto === null ? (
          <p className="text-sm text-muted">Automation status is not available to your account.</p>
        ) : (
          <div className={TILES}>
            <CountTile
              label="Source updates"
              value={updates}
              onClick={() => go("imports")}
              tone={updates ? "warn" : undefined}
            />
            <CountTile
              label="Unreachable sources"
              value={unreachable + auto.broken_sources.length}
              onClick={() => go("automation")}
              tone={unreachable + auto.broken_sources.length ? "danger" : undefined}
            />
            <CountTile
              label="Failed runs"
              value={failedRuns}
              onClick={() => go("errors")}
              tone={failedRuns ? "danger" : undefined}
              hint={`of last ${auto.runs.length}`}
            />
            {auto.runs[0] && (
              <CountTile
                label="Last run"
                value=""
                onClick={() => go("automation")}
                hint={`${taskName(auto.runs[0].task)}: ${words(auto.runs[0].status)}, ${fmt(auto.runs[0].at)}`}
              />
            )}
          </div>
        )}
      </section>

      <details className="card text-sm">
        <summary className="fold flex min-h-11 cursor-pointer items-center px-3 font-semibold">
          Queue by record type
        </summary>
        <ul className="grid grid-cols-2 gap-x-4 border-t border-border px-3 py-2 lg:grid-cols-3">
          {Object.entries(summary.review_queue).map(([k, n]) => (
            <li key={k} className="flex items-start justify-between gap-2 py-1">
              <span className="min-w-0">{modelName(k)}</span>
              <span className="font-medium tabular-nums">{n.toLocaleString()}</span>
            </li>
          ))}
        </ul>
      </details>

      <p className="text-sm">
        <a href={databaseUrl} className="inline-flex min-h-11 items-center text-primary underline">
          Open the database editor
        </a>{" "}
        <HelpTip label="About the database editor">
          The page titled “Django administration” is the raw editor behind this panel. You rarely
          need it: use it to manage users or fix a single field. Sign in there with the same
          username and password as here.
        </HelpTip>
      </p>
    </div>
  );
}
