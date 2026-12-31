"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/primitives";
import { RowMenu } from "@/components/ui/row-menu";
import { apiSend } from "@/lib/client-api";
import { ROW, ROWS, ROW_BUTTON } from "./parts";
import { ListShell, errText, fmt, useList } from "./tabs";

interface Coverage {
  iso2: string;
  name: string;
  mode: string;
  registrations: number;
  applications?: number;
  products: number;
  sourced_pct: number;
  min_registrations: number;
  min_sourced_pct: number;
  indexable: boolean;
  blockers: string[];
}

const sameNeeds = (rows: Coverage[]) =>
  rows.every(
    (r) =>
      r.min_registrations === rows[0].min_registrations &&
      r.min_sourced_pct === rows[0].min_sourced_pct,
  );

/** Which countries search engines may index, and exactly what each one still needs. */
export function CoverageTab() {
  const list = useList<Coverage>("/staff/country-coverage");
  return (
    <div className="space-y-3">
      <ListShell list={list} empty="No countries.">
        {(rows) => (
          <>
            {sameNeeds(rows) && (
              <p className="text-sm text-text-2">
                A country goes to Google at {rows[0].min_registrations} registrations and{" "}
                {rows[0].min_sourced_pct}% sourced and dated.
              </p>
            )}
            <ul className={ROWS}>
              {rows.map((c) => (
                <li key={c.iso2} className="px-3 py-2">
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">
                      {c.name}
                      {c.mode !== "auto" && (
                        <span className="text-xs text-muted"> (override: {c.mode})</span>
                      )}
                    </span>
                    <span
                      className={`shrink-0 text-[0.8125rem] ${c.indexable ? "text-ok" : "text-warn"}`}
                    >
                      {c.indexable ? "In Google" : "Kept out for now"}
                    </span>
                  </p>
                  <p className="text-[0.8125rem] leading-[1.125rem] text-muted">
                    {c.registrations.toLocaleString()} registrations
                    {!!c.applications && `, ${c.applications.toLocaleString()} applications`} ·{" "}
                    {c.products.toLocaleString()} products · {c.sourced_pct}% sourced
                    {!sameNeeds(rows) &&
                      ` (needs ${c.min_registrations} and ${c.min_sourced_pct}%)`}
                  </p>
                  {c.blockers.length > 0 && (
                    <p className="text-[0.8125rem] leading-[1.125rem]">
                      Still needed: {c.blockers.join("; ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </ListShell>
    </div>
  );
}

interface Suggestion {
  slug: string;
  name: string;
  via: "spelling" | "ai";
}

interface Miss {
  id: number;
  query: string;
  example: string;
  count: number;
  last_seen: string;
  suggestions: Suggestion[];
}

/**
 * Searches that found nothing, most frequent first: the import priority list. Where a listed
 * generic matches the spelling (or the AI names one that is listed), one click adds the visitor's
 * spelling as a synonym, so the same search finds it next time. Nothing is added without a click.
 */
export function MissesTab() {
  const list = useList<Miss>("/staff/search-misses");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [ai, setAi] = useState<Record<number, { suggestions: Suggestion[]; note: string }>>({});

  async function run(id: number, action: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }
  const resolve = (id: number) =>
    run(id, async () => {
      await apiSend("POST", `/staff/search-misses/${id}/resolve`, { resolved: true });
      list.reload();
    });
  const accept = (id: number, slug: string) =>
    run(id, async () => {
      await apiSend("POST", `/staff/search-misses/${id}/accept`, { generic: slug });
      list.reload();
    });
  const askAi = (id: number) =>
    run(id, async () => {
      const out = await apiSend<{ suggestions: Suggestion[]; note: string }>(
        "POST",
        `/staff/search-misses/${id}/ai-suggest`,
      );
      if (out) setAi((m) => ({ ...m, [id]: out }));
    });

  return (
    <div className="space-y-3">
      {error && <Alert tone="danger">{error}</Alert>}
      <ListShell
        list={list}
        empty="No failed searches."
        hint="Every recent search found something. Words that find nothing will be listed here."
      >
        {(rows) => (
          <ul className={ROWS}>
            {rows.map((m) => {
              const fromAi = ai[m.id];
              const [best, ...others] = [...m.suggestions, ...(fromAi?.suggestions ?? [])];
              const why = (s: Suggestion) => (s.via === "ai" ? "AI suggested" : "similar spelling");
              const word = m.example || m.query;
              return (
                <li key={m.id} className={`${ROW} flex-wrap items-center justify-end`}>
                  <div className="min-w-0 flex-1 basis-32 [overflow-wrap:anywhere]">
                    <p className="font-medium">{word}</p>
                    <p className="text-[0.8125rem] leading-[1.125rem] text-muted">
                      {m.count} search{m.count === 1 ? "" : "es"} · last {fmt(m.last_seen)}
                      {best && ` · ${why(best)}`}
                      {!best && fromAi && ` · ${fromAi.note || "No suggestion."}`}
                    </p>
                  </div>
                  <div className="flex max-w-full items-center gap-2">
                    {best ? (
                      <button
                        type="button"
                        className={ROW_BUTTON}
                        disabled={busy === m.id}
                        onClick={() => accept(m.id, best.slug)}
                      >
                        Link to {best.name}
                      </button>
                    ) : (
                      !fromAi && (
                        <button
                          type="button"
                          className={ROW_BUTTON}
                          disabled={busy === m.id}
                          aria-label={`Ask AI which drug ${word} is`}
                          onClick={() => askAi(m.id)}
                        >
                          {busy === m.id ? "Please wait…" : "Ask AI"}
                        </button>
                      )
                    )}
                    <RowMenu
                      label={`Actions for ${word}`}
                      items={[
                        ...others.map((s) => ({
                          label: `Link to ${s.name} (${why(s)})`,
                          disabled: busy === m.id,
                          onClick: () => void accept(m.id, s.slug),
                        })),
                        {
                          label: "Mark done",
                          disabled: busy === m.id,
                          onClick: () => void resolve(m.id),
                        },
                      ]}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </ListShell>
    </div>
  );
}
