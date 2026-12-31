"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/forms";
import { Alert, DataTable, EmptyState, td } from "@/components/ui/primitives";
import { apiFetch, apiSend } from "@/lib/client-api";
import { summaryText, taskName, words } from "./labels";
import { SubHead } from "./parts";
import { SafeLink } from "./pipeline-ui";
import { errText, fmt } from "./tabs";

interface Status {
  can_run: boolean;
  tasks: string[];
  runs: {
    id: number;
    task: string;
    status: string;
    summary: Record<string, unknown>;
    error: string;
    at: string;
  }[];
  broken_sources: {
    id: number;
    title: string;
    url: string;
    error: string;
    failures: number;
    checked_at: string;
  }[];
  feeds: {
    id: number;
    name: string;
    kind: string;
    enabled: boolean;
    last_run_at: string | null;
    last_result: string;
  }[];
  data_sources: {
    id: number;
    name: string;
    publisher: string;
    country: string;
    url: string;
    licence: string;
    monitored: boolean;
    reachable: boolean | null;
    error: string;
    update_available: boolean;
    last_checked_at: string | null;
    can_import: boolean;
    import_enabled: boolean;
    terms_confirmed: boolean;
    last_imported_at: string | null;
    last_import_result: string;
  }[];
}

function sourceState(d: Status["data_sources"][number]): string {
  if (d.last_checked_at === null) return "not checked yet";
  if (d.reachable) return d.update_available ? "reachable, update available" : "reachable";
  return d.reachable === false ? "unreachable" : "skipped";
}

function importState(d: Status["data_sources"][number]): string {
  if (!d.can_import) return "monitor only";
  if (!d.terms_confirmed) return "terms not confirmed";
  return d.import_enabled ? "import on" : "import off";
}

export function AutomationTab() {
  const [data, setData] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [n, setN] = useState(0);

  useEffect(() => {
    let live = true;
    apiFetch<Status>("/staff/automation")
      .then((d) => live && setData(d))
      .catch(() => live && setError("Could not load automation status."));
    return () => {
      live = false;
    };
  }, [n]);

  async function run(task: string) {
    setBusy(task);
    setError(null);
    try {
      await apiSend("POST", `/staff/automation/run/${task}`, {});
      setN((v) => v + 1);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }

  if (!data) return error ? <Alert tone="danger">{error}</Alert> : null;
  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {data.can_run && (
        <details className="card text-sm">
          <summary className="fold flex min-h-11 cursor-pointer items-center px-3 font-semibold">
            Run a job now
          </summary>
          <div className="grid grid-cols-2 gap-2 border-t border-border p-3 lg:grid-cols-4">
            {data.tasks.map((t) => (
              <Button
                key={t}
                variant="secondary"
                className="!px-2 leading-tight"
                loading={busy === t}
                disabled={busy !== null}
                onClick={() => run(t)}
              >
                {taskName(t)}
              </Button>
            ))}
          </div>
        </details>
      )}

      <section aria-labelledby="sources-h">
        <SubHead
          id="sources-h"
          title="Official lists"
          help="Checked daily. Once you accept a publisher's terms in the Source registry, changed lists import themselves and records that pass the checks are published as official listings."
        />
        <DataTable records caption="External data sources" columns={["Source", "Status", "Import"]}>
          <tbody>
            {data.data_sources.map((d) => (
              <tr key={d.id}>
                <td className={td}>
                  <a href={d.url} rel="noopener noreferrer" target="_blank" className="underline">
                    {d.name}
                  </a>
                  <p className="text-xs text-muted">
                    {[d.publisher, d.country].filter(Boolean).join(" · ")}
                  </p>
                  {d.licence && <p className="wide-only text-xs text-muted">{d.licence}</p>}
                </td>
                <td className={td}>
                  <span className={d.reachable === false ? "text-danger" : ""}>
                    {sourceState(d)}
                    {d.error && ` (${d.error})`}
                  </span>
                  {d.last_checked_at && (
                    <p className="text-xs text-muted">checked {fmt(d.last_checked_at)}</p>
                  )}
                </td>
                <td className={td}>
                  {importState(d)}
                  {(d.last_imported_at || d.last_import_result) && (
                    <p className="text-xs text-muted">
                      {d.last_imported_at ? `${fmt(d.last_imported_at)}: ` : ""}
                      {d.last_import_result}
                    </p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section aria-labelledby="feeds-h" className="min-w-0">
          <SubHead
            id="feeds-h"
            title="Feeds"
            help="Feeds bring in jobs and news from other sites. They are optional; add one in the database editor."
          />
          {data.feeds.length === 0 ? (
            <p className="text-sm text-muted">None registered.</p>
          ) : (
            <DataTable records caption="Registered feeds" columns={["Feed", "Status", "Last run"]}>
              <tbody>
                {data.feeds.map((f) => (
                  <tr key={f.id}>
                    <td className={td}>
                      {f.name} <span className="text-xs text-muted">({f.kind})</span>
                    </td>
                    <td className={td}>{f.enabled ? "enabled" : "disabled"}</td>
                    <td className={td}>
                      {f.last_run_at ? fmt(f.last_run_at) : "never run"}
                      {f.last_result && <p className="text-xs text-muted">{f.last_result}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </section>

        <section aria-labelledby="broken-h" className="min-w-0">
          <SubHead id="broken-h" title="Sources with broken links" />
          {data.broken_sources.length === 0 ? (
            <p className="text-sm text-muted">None. Every link opened at the last check.</p>
          ) : (
            <DataTable
              records
              caption="Sources whose URL failed the last check"
              columns={["Source", "Problem", "Failures in a row"]}
            >
              <tbody>
                {data.broken_sources.map((s) => (
                  <tr key={s.id}>
                    <td className={td}>
                      {s.title}
                      <p className="text-xs">
                        <SafeLink href={s.url} wrap className="[overflow-wrap:anywhere]" />
                      </p>
                    </td>
                    <td className={td}>
                      {s.error}
                      <p className="text-xs text-muted">{fmt(s.checked_at)}</p>
                    </td>
                    <td className={td} data-unit=" failures in a row">
                      {s.failures}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </section>
      </div>

      <section aria-labelledby="runs-h">
        <SubHead id="runs-h" title="Recent runs" />
        {data.runs.length === 0 ? (
          <EmptyState title="No runs yet." />
        ) : (
          <DataTable
            records
            rows={data.runs.length}
            caption="Recent automation runs"
            columns={["Job", "Result", "When"]}
          >
            <tbody>
              {data.runs.map((r) => {
                const detail = r.error || summaryText(r.summary);
                return (
                  <tr key={r.id}>
                    <td className={td}>{taskName(r.task)}</td>
                    <td className={td}>
                      <span className={r.status === "failed" ? "text-danger" : ""}>
                        {words(r.status)}
                      </span>
                      {detail && <p className="text-xs text-muted">{detail}</p>}
                    </td>
                    <td className={td}>{fmt(r.at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </section>
    </div>
  );
}
