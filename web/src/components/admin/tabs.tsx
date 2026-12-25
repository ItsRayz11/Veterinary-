"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Field, Select, Skeleton, TextInput } from "@/components/ui/forms";
import { Modal } from "@/components/ui/modal";
import { Alert, DataTable, EmptyState, td } from "@/components/ui/primitives";
import { ClientApiError, apiFetch, apiSend } from "@/lib/client-api";
import { BulkDialog } from "./bulk-dialog";
import { ReviewWorkspace } from "./review-workspace";

const STATUSES = [
  ["needs_verification", "Needs verification"],
  ["imported_unverified", "Imported, not reviewed"],
  ["source_found_pending_review", "Source found, pending review"],
  ["manufacturer_supplied", "Manufacturer supplied"],
  ["official_regulatory", "Official regulatory source"],
  ["expert_reviewed", "Expert reviewed"],
  ["verified", "Verified"],
  ["deprecated", "Deprecated"],
  ["archived", "Archived"],
] as const;

export const fmt = (iso: string) => new Date(iso).toLocaleString();
export const errText = (e: unknown) =>
  e instanceof ClientApiError ? e.message : "Something went wrong.";

/** Loads a list endpoint; `reload` re-runs it. */
export function useList<T>(path: string) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    apiFetch<{ results: T[]; count?: number }>(path)
      .then((d) => {
        if (!live) return;
        setRows(d?.results ?? []);
        setCount(d?.count ?? null);
        setError(d ? null : "Not permitted.");
      })
      .catch(() => live && setError("Could not load this list."));
    return () => {
      live = false;
    };
  }, [path, n]);
  const reload = useCallback(() => setN((v) => v + 1), []);
  return { rows, error, count, reload };
}

export function ListShell<T>({
  list,
  empty,
  hint,
  children,
}: {
  list: { rows: T[] | null; error: string | null };
  empty: string;
  /** What fills this list, so an empty section explains itself. */
  hint?: string;
  children: (rows: T[]) => React.ReactNode;
}) {
  if (list.error) return <Alert tone="danger">{list.error}</Alert>;
  if (!list.rows) return <Skeleton className="h-24 w-full" />;
  if (!list.rows.length) return <EmptyState title={empty}>{hint}</EmptyState>;
  return <>{children(list.rows)}</>;
}

/* ---------- Review queue ---------- */

interface QueueItem {
  model: string;
  id: number;
  label: string;
  review_status: string;
  is_development_data: boolean;
  has_source: boolean;
  updated_at: string;
}
const PAGE_SIZE = 25;
const keyOf = (r: QueueItem) => `${r.model}-${r.id}`;
interface Version {
  date: string;
  by: string | null;
  created?: boolean;
  changes: { field: string; old: string; new: string }[];
}

export function ReviewQueueTab({
  counts,
  canApprove,
  onChanged,
}: {
  counts: Record<string, number>;
  canApprove: boolean;
  onChanged: () => void;
}) {
  const [model, setModel] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page) });
  if (model) params.set("model", model);
  if (query) params.set("q", query);
  const list = useList<QueueItem>(`/staff/review-queue?${params}`);
  const pages = Math.max(1, Math.ceil((list.count ?? 0) / PAGE_SIZE));
  const [detail, setDetail] = useState<{ model: string; id: number } | null>(null);
  const [target, setTarget] = useState<QueueItem | null>(null);
  const [picked, setPicked] = useState<Map<string, [string, number]>>(new Map());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [history, setHistory] = useState<{ label: string; versions: Version[] } | null>(null);
  const [status, setStatus] = useState<string>(STATUSES[1][0]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (r: QueueItem) =>
    setPicked((m) => {
      const next = new Map(m);
      if (!next.delete(keyOf(r))) next.set(keyOf(r), [r.model, r.id]);
      return next;
    });

  async function submit() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await apiSend("POST", `/staff/review-queue/${target.model}/${target.id}/status`, {
        status,
        reason,
      });
      setTarget(null);
      setReason("");
      list.reload();
      onChanged();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  function showDetail(item: QueueItem) {
    setDetail({ model: item.model, id: item.id });
  }

  async function showHistory(item: QueueItem) {
    try {
      const h = await apiFetch<{ label: string; versions: Version[] }>(
        `/staff/review-queue/${item.model}/${item.id}/history`,
      );
      setHistory(h ?? { label: item.label, versions: [] });
    } catch {
      setHistory({ label: item.label, versions: [] });
    }
  }

  return (
    <div className="space-y-3">
      {error && !target && <Alert tone="danger">{error}</Alert>}
      <form
        className="flex items-start gap-2"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQuery(search.trim());
        }}
      >
        <div className="flex-1">
          <Field
            id="queue-search"
            label="Search the queue"
            hint="Name, brand, title or registration number"
          >
            <TextInput
              id="queue-search"
              type="search"
              value={search}
              maxLength={100}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
        </div>
        <Button type="submit" variant="secondary" className="mt-6">
          Search
        </Button>
      </form>
      <Field id="model-filter" label="Record type">
        <Select
          id="model-filter"
          value={model}
          onChange={(e) => {
            setModel(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All types</option>
          {Object.entries(counts).map(([k, n]) => (
            <option key={k} value={k}>
              {k} ({n})
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex min-h-11 flex-wrap items-center gap-2 text-sm">
        <Button
          variant="secondary"
          disabled={!list.rows?.length}
          onClick={() =>
            setPicked((m) => {
              const next = new Map(m);
              list.rows?.forEach((r) => next.set(keyOf(r), [r.model, r.id]));
              return next;
            })
          }
        >
          Select this page
        </Button>
        {picked.size > 0 && (
          <>
            <Button onClick={() => setBulkOpen(true)}>Change {picked.size} selected</Button>
            <Button variant="secondary" onClick={() => setPicked(new Map())}>
              Clear
            </Button>
          </>
        )}
      </div>
      <ListShell
        list={list}
        empty="Nothing waiting for review."
        hint="Imported product facts are checked and published by the daily job. Only records it could not decide, and all doses, come here."
      >
        {(rows) => (
          <DataTable
            caption="Records waiting for review"
            columns={["Record", "Type", "Status", "Source", "Actions"]}
          >
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.model}-${r.id}`}>
                  <td className={td}>
                    <label className="mr-2 inline-flex min-h-11 min-w-8 items-center align-middle sm:min-h-0">
                      <input
                        type="checkbox"
                        className="size-5"
                        checked={picked.has(keyOf(r))}
                        onChange={() => toggle(r)}
                      />
                      <span className="sr-only">Select {r.label}</span>
                    </label>
                    {r.label}
                    {r.is_development_data && (
                      <span className="ml-2 rounded bg-warn-bg px-1 text-xs text-warn">
                        development data
                      </span>
                    )}
                  </td>
                  <td className={td}>{r.model}</td>
                  <td className={td}>{r.review_status.replaceAll("_", " ")}</td>
                  <td className={td}>{r.has_source ? "Linked" : "None"}</td>
                  <td className={`${td} row-actions space-x-3 lg:whitespace-nowrap`}>
                    <button className="text-primary underline" onClick={() => showDetail(r)}>
                      Review
                    </button>
                    <button className="text-primary underline" onClick={() => setTarget(r)}>
                      Change status
                    </button>
                    <button className="text-primary underline" onClick={() => showHistory(r)}>
                      History
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </ListShell>

      {list.count !== null && list.count > 0 && (
        <nav aria-label="Queue pages" className="flex items-center justify-between text-sm">
          <span className="text-muted" aria-live="polite">
            {list.count} record{list.count === 1 ? "" : "s"} · page {page} of {pages}
          </span>
          <span className="flex gap-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </span>
        </nav>
      )}

      <BulkDialog
        open={bulkOpen}
        selection={picked.size ? { kind: "ids", ids: [...picked.values()] } : null}
        canApprove={canApprove}
        onClose={() => setBulkOpen(false)}
        onDone={() => {
          setPicked(new Map());
          list.reload();
          onChanged();
        }}
      />

      <ReviewWorkspace
        target={detail}
        canApprove={canApprove}
        onClose={() => setDetail(null)}
        onChanged={() => {
          list.reload();
          onChanged();
        }}
      />

      <Modal
        open={!!target}
        title={`Change status: ${target?.label ?? ""}`}
        onClose={() => setTarget(null)}
      >
        <div className="space-y-3">
          {error && <Alert tone="danger">{error}</Alert>}
          <Field
            id="new-status"
            label="New status"
            hint="Public statuses need a linked source; sign-off needs a veterinarian reviewer."
          >
            <Select id="new-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="reason" label="Reason (recorded in the audit log)">
            <TextInput
              id="reason"
              value={reason}
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <div className="dialog-actions">
            <Button variant="secondary" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button loading={busy} onClick={submit}>
              Apply
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!history}
        title={`History: ${history?.label ?? ""}`}
        onClose={() => setHistory(null)}
      >
        <div className="space-y-3 text-sm">
          {history?.versions.length === 0 && <p className="text-muted">No history recorded.</p>}
          {history?.versions.map((v, i) => (
            <div key={i} className="rounded border border-border p-2">
              <p className="text-xs text-muted">
                {fmt(v.date)} by {v.by ?? "system"}
                {v.created ? " (created)" : ""}
              </p>
              <ul>
                {v.changes.map((c) => (
                  <li key={c.field}>
                    <span className="font-medium">{c.field}</span>:{" "}
                    <del className="text-danger">{c.old || "(empty)"}</del>{" "}
                    <ins className="text-ok no-underline">{c.new || "(empty)"}</ins>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="dialog-actions">
          <Button variant="secondary" onClick={() => setHistory(null)}>
            Close
          </Button>
        </div>
      </Modal>
    </div>
  );
}

/* ---------- Price submissions ---------- */

interface Submission {
  id: number;
  kind: string;
  product: string;
  country: string;
  region: string;
  city: string;
  currency: string;
  price_type: string;
  amount: string | null;
  target: string | null;
  note: string;
  evidence_url: string;
  submitted_by: string;
  created_at: string;
  /** Advisory comparison with published prices (same pack, country, currency, type). */
  screening?: { references: number; median: string | null; outlier: boolean };
}

function Screening({ s }: { s: Submission }) {
  const sc = s.screening;
  if (s.kind !== "new_price" || !sc) return null;
  if (sc.outlier)
    return (
      <p className="mt-1 text-xs font-medium text-warn">
        Far from {sc.references} published prices (typical {s.currency} {sc.median}). Check the
        evidence before approving.
      </p>
    );
  if (sc.references >= 3)
    return (
      <p className="mt-1 text-xs text-muted">
        In line with {sc.references} published prices (typical {s.currency} {sc.median})
      </p>
    );
  return <p className="mt-1 text-xs text-muted">Too few published prices to compare</p>;
}

export function PricesTab({ onChanged }: { onChanged: () => void }) {
  const list = useList<Submission>("/staff/price-submissions");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<Submission | null>(null);
  const [note, setNote] = useState("");

  async function decide(s: Submission, decision: "approve" | "reject", text: string) {
    setBusy(s.id);
    setError(null);
    try {
      await apiSend("POST", `/staff/price-submissions/${s.id}/${decision}`, { note: text });
      setRejecting(null);
      setNote("");
      list.reload();
      onChanged();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="danger">{error}</Alert>}
      <ListShell
        list={list}
        empty="No prices waiting."
        hint="Signed-in visitors can send a price from a product page; it appears here for you to approve."
      >
        {(rows) => (
          <DataTable
            caption="Pending price submissions"
            columns={["Product", "Submission", "Where", "By", "Actions"]}
          >
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className={td}>{s.product}</td>
                  <td className={td}>
                    {s.kind === "new_price"
                      ? `${s.currency} ${s.amount} (${s.price_type})`
                      : `Reports as incorrect: ${s.target}`}
                    <Screening s={s} />
                    {s.note && <p className="text-muted">{s.note}</p>}
                    {s.evidence_url && (
                      <a
                        className="inline-flex min-h-11 items-center text-primary underline sm:min-h-0"
                        href={s.evidence_url}
                        rel="noopener noreferrer nofollow"
                        target="_blank"
                      >
                        Evidence
                      </a>
                    )}
                  </td>
                  <td className={td}>{[s.city, s.region, s.country].filter(Boolean).join(", ")}</td>
                  <td className={td}>
                    {s.submitted_by}
                    <p className="text-xs text-muted">{fmt(s.created_at)}</p>
                  </td>
                  <td className={`${td} row-actions space-x-2 lg:whitespace-nowrap`}>
                    <Button loading={busy === s.id} onClick={() => decide(s, "approve", "")}>
                      Approve
                    </Button>
                    <Button variant="secondary" onClick={() => setRejecting(s)}>
                      Reject
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </ListShell>
      <Modal open={!!rejecting} title="Reject submission" onClose={() => setRejecting(null)}>
        <div className="space-y-3">
          <Field id="reject-note" label="Reason (required)">
            <TextInput
              id="reject-note"
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <div className="dialog-actions">
            <Button variant="secondary" onClick={() => setRejecting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={!note.trim()}
              onClick={() => rejecting && decide(rejecting, "reject", note)}
            >
              Reject
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/* ---------- Question reports ---------- */

interface Report {
  id: number;
  question_id: number;
  question: string;
  message: string;
  reporter: string;
  created_at: string;
}

export function QuestionReportsTab({ onChanged }: { onChanged: () => void }) {
  const list = useList<Report>("/staff/question-reports");
  const triage = useList<{ id: number; category: string; escalate: boolean; reasons: string[] }>(
    "/staff/ai/report-triage/",
  );
  const flags = new Map((triage.rows ?? []).map((t) => [t.id, t]));
  const [error, setError] = useState<string | null>(null);

  async function resolve(r: Report) {
    try {
      await apiSend("POST", `/staff/question-reports/${r.id}/resolve`, {});
      list.reload();
      onChanged();
    } catch (e) {
      setError(errText(e));
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="danger">{error}</Alert>}
      <ListShell
        list={list}
        empty="No open question reports."
        hint="Students can report a mistake from inside an exam."
      >
        {(rows) => (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="card p-3 text-sm">
                <p className="font-medium">{r.question}</p>
                {flags.get(r.id) && flags.get(r.id)!.category !== "ok" && (
                  <p className="mt-1 text-xs text-warn">
                    Triage: {flags.get(r.id)!.category.replaceAll("_", " ")}
                    {flags.get(r.id)!.escalate ? " (veterinarian reviewer needed)" : ""} ·{" "}
                    {flags.get(r.id)!.reasons.join("; ")}
                  </p>
                )}
                <p className="mt-1">{r.message}</p>
                <p className="mt-1 text-xs text-muted">
                  {r.reporter}, {fmt(r.created_at)}
                </p>
                <Button variant="secondary" className="mt-2" onClick={() => resolve(r)}>
                  Mark resolved
                </Button>
              </li>
            ))}
          </ul>
        )}
      </ListShell>
    </div>
  );
}

/* ---------- Audit log (admin) ---------- */

interface AuditRow {
  id: number;
  at: string;
  actor: string | null;
  action: string;
  object: string;
  reason: string;
}

export function AuditLogTab() {
  const list = useList<AuditRow>("/staff/audit-log");
  return (
    <ListShell list={list} empty="No audit entries yet.">
      {(rows) => (
        <DataTable
          rows={rows.length}
          caption="Most recent audit log entries"
          columns={["When", "Who", "Action", "Object", "Reason"]}
        >
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className={td}>{fmt(a.at)}</td>
                <td className={td}>{a.actor ?? "system"}</td>
                <td className={td}>{a.action}</td>
                <td className={td}>{a.object}</td>
                <td className={td}>{a.reason}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </ListShell>
  );
}
