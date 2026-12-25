"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/forms";
import { Alert, DataTable, EmptyState, td } from "@/components/ui/primitives";
import { apiFetch, apiSend } from "@/lib/client-api";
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
    <div className="space-y-6">
      {error && <Alert tone="danger">{error}</Alert>}
      <p className="text-sm text-muted">
        These jobs run every morning on their own. Use a button only to run one now.
      </p>
      {data.can_run && (
        <div className="flex flex-wrap gap-2">
          {data.tasks.map((t) => (
            <Button key={t} variant="secondary" loading={busy === t} onClick={() => run(t)}>
              Run {t} now
            </Button>
          ))}
        </div>
      )}

      <section aria-labelledby="sources-h" className="space-y-2">
        <h3 id="sources-h" className="font-semibold">
          External data sources
        </h3>
        <p className="text-sm text-muted">
          Checked daily. Once you accept a publisher&apos;s terms in the Source registry, changed
          lists import themselves and records that pass the checks are published as official
          listings.
        </p>
        <DataTable caption="External data sources" columns={["Source", "Status", "Import"]}>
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
                  <p className="text-xs text-muted">{d.licence}</p>
                </td>
                <td className={td}>
                  {sourceState(d)}
                  <p className="text-xs text-muted">
                    {d.last_checked_at ? fmt(d.last_checked_at) : ""}
                    {d.error ? ` · ${d.error}` : ""}
                  </p>
                </td>
                <td className={td}>
                  {importState(d)}
                  <p className="text-xs text-muted">
                    {d.last_imported_at ? `${fmt(d.last_imported_at)}: ` : ""}
                    {d.last_import_result}
                  </p>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section aria-labelledby="feeds-h" className="min-w-0 space-y-2">
          <h3 id="feeds-h" className="font-semibold">
            Feeds
          </h3>
          {data.feeds.length === 0 ? (
            <EmptyState title="No feeds registered.">
              Feeds bring in jobs and news from other sites. They are optional; add one in the
              database editor.
            </EmptyState>
          ) : (
            <DataTable caption="Registered feeds" columns={["Feed", "Status", "Last run"]}>
              <tbody>
                {data.feeds.map((f) => (
                  <tr key={f.id}>
                    <td className={td}>
                      {f.name} <span className="text-xs text-muted">({f.kind})</span>
                    </td>
                    <td className={td}>{f.enabled ? "enabled" : "disabled"}</td>
                    <td className={td}>
                      {f.last_run_at ? fmt(f.last_run_at) : "never"}
                      <p className="text-xs text-muted">{f.last_result}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </section>

        <section aria-labelledby="broken-h" className="min-w-0 space-y-2">
          <h3 id="broken-h" className="font-semibold">
            Sources with broken links
          </h3>
          {data.broken_sources.length === 0 ? (
            <EmptyState title="No broken links.">
              Every source link opened at the last check.
            </EmptyState>
          ) : (
            <DataTable
              caption="Sources whose URL failed the last check"
              columns={["Source", "Problem", "Failures in a row"]}
            >
              <tbody>
                {data.broken_sources.map((s) => (
                  <tr key={s.id}>
                    <td className={td}>
                      {s.title}
                      <p className="break-all text-xs text-muted">{s.url}</p>
                    </td>
                    <td className={td}>
                      {s.error}
                      <p className="text-xs text-muted">{fmt(s.checked_at)}</p>
                    </td>
                    <td className={td}>{s.failures}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </section>
      </div>

      <section aria-labelledby="runs-h" className="space-y-2">
        <h3 id="runs-h" className="font-semibold">
          Recent runs
        </h3>
        {data.runs.length === 0 ? (
          <EmptyState title="No runs yet." />
        ) : (
          <DataTable
            rows={data.runs.length}
            caption="Recent automation runs"
            columns={["When", "Task", "Result"]}
          >
            <tbody>
              {data.runs.map((r) => (
                <tr key={r.id}>
                  <td className={td}>{fmt(r.at)}</td>
                  <td className={td}>{r.task}</td>
                  <td className={td}>
                    {r.status}
                    <p className="text-xs text-muted">{r.error || JSON.stringify(r.summary)}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </section>
    </div>
  );
}
