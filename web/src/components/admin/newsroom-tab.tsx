"use client";

import { ArrowRight } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button, Field, Select, Skeleton, TextInput } from "@/components/ui/forms";
import { Modal } from "@/components/ui/modal";
import { Alert, DataTable, EmptyState, td, th } from "@/components/ui/primitives";
import { apiFetch, apiSend } from "@/lib/client-api";
import { CrudSection, type FieldDef } from "./crud-section";
import { ListShell, errText, fmt, useList } from "./tabs";

/* The whole automatic newsroom on one screen: what came in, what each AI step did and cost, what
   was published, and what needs a person. It only reads and switches: the work itself runs in
   GitHub Actions (docs/NEWSROOM.md). */

interface Overview {
  days: number;
  enabled: boolean;
  last_run_at: string | null;
  last_note: string;
  runner_has_key: boolean | null;
  budget_usd: string;
  spent_usd: string;
  problems: { severity: "danger" | "warn" | "info"; text: string }[];
  statuses: { status: string; label: string; count: number }[];
  published: { kind: string; count: number }[];
  calls: {
    stage: string;
    model: string;
    calls: number;
    failed: number;
    cost_usd: string;
    seconds: number;
  }[];
  call_errors: { at: string; stage: string; model: string; error: string }[];
  countries: { iso2: string; name: string; total: number; on: number; broken: number }[];
}
interface Item {
  id: number;
  title: string;
  url: string;
  source: string;
  status: string;
  status_label: string;
  kind: string;
  clinical: boolean;
  reason: string;
  found_at: string;
  public_path: string;
  link_ok: boolean | null;
  cost_usd: string;
}
interface ItemDetail extends Item {
  events: { at: string; stage: string; ok: boolean; message: string }[];
  calls: {
    at: string;
    stage: string;
    model: string;
    ok: boolean;
    error: string;
    input_tokens: number;
    output_tokens: number;
    cost_usd: string;
    seconds: number;
  }[];
  text: string;
}
interface Source extends Record<string, unknown> {
  id: number;
  name: string;
  url: string;
  country_name: string;
  enabled: boolean;
  last_ok_at: string | null;
  last_run_at: string | null;
  last_error: string;
  consecutive_failures: number;
  published: number;
}

const STEP: Record<string, string> = {
  watch: "Found",
  read: "Read",
  sort: "Sort",
  write: "Write",
  check: "Fact check",
  publish: "Publish",
  retry: "Retry",
  error: "Error",
};
const KIND: Record<string, string> = {
  job: "Jobs",
  scholarship: "Scholarships",
  admission: "Admission articles",
  event: "Event articles",
  news: "News articles",
  past_paper: "Past papers",
  book: "Books",
};
const MODELS = [
  ["claude-opus-5-6", "Claude Opus 5.6 (best, dearest)"],
  ["claude-sonnet-5-6", "Claude Sonnet 5.6 (about half the price)"],
  ["claude-haiku-5-5", "Claude Haiku 5.5 (cheapest)"],
] as const;
const FLOW = ["new", "read", "sorted", "published"];
const usd = (v: string, digits = 2) => `$${Number(v).toFixed(digits)}`;

const VIEWS = ["Status", "Items", "Websites", "Settings"] as const;
type View = (typeof VIEWS)[number];

export function NewsroomTab({ isAdmin, isModerator }: { isAdmin: boolean; isModerator: boolean }) {
  const [view, setView] = useState<View>("Status");
  const [status, setStatus] = useState("");
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Newsroom views" className="flex flex-wrap gap-2">
        {VIEWS.filter((v) => isAdmin || v === "Status" || v === "Items").map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={`min-h-11 rounded-[var(--radius-md)] border px-4 text-sm ${view === v ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:bg-surface-2"}`}
          >
            {v}
          </button>
        ))}
      </div>
      {view === "Status" && (
        <StatusView
          isAdmin={isAdmin}
          show={(s) => {
            setStatus(s);
            setView("Items");
          }}
        />
      )}
      {view === "Items" && (
        <ItemsView status={status} setStatus={setStatus} isModerator={isModerator} />
      )}
      {view === "Websites" && isAdmin && <SourcesView />}
      {view === "Settings" && isAdmin && <SettingsView />}
    </div>
  );
}

function StatusView({ isAdmin, show }: { isAdmin: boolean; show: (status: string) => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const load = useCallback(
    () =>
      apiFetch<Overview>("/staff/newsroom/")
        .then((d) => (d ? setData(d) : setError("Not permitted.")))
        .catch(() => setError("Could not load the newsroom status.")),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(iso2: string, action: "pause" | "resume") {
    setBusy(iso2 || "INT");
    setError(null);
    try {
      await apiSend("POST", `/staff/newsroom/countries/${iso2 || "INT"}/${action}/`, {});
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy("");
    }
  }

  if (!data)
    return error ? <Alert tone="danger">{error}</Alert> : <Skeleton className="h-48 w-full" />;
  const count = (s: string) => data.statuses.find((x) => x.status === s);
  const flow = FLOW.map(count).filter((x) => !!x);
  const rest = data.statuses.filter((s) => !FLOW.includes(s.status));
  const budget = Number(data.budget_usd);
  const spent = Number(data.spent_usd);
  return (
    <div className="space-y-6">
      {error && <Alert tone="danger">{error}</Alert>}
      {!data.enabled && (
        <Alert tone="info" title="The newsroom is off">
          Nothing is collected or published. Turn it on under Settings.
        </Alert>
      )}
      {data.problems.length > 0 && (
        <section aria-labelledby="nr-problems" className="space-y-2">
          <h3 id="nr-problems" className="font-medium">
            Needs attention
          </h3>
          {data.problems.map((p) => (
            <Alert key={p.text} tone={p.severity}>
              {p.text}
            </Alert>
          ))}
        </section>
      )}

      <dl className="card grid gap-4 p-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted">Last run</dt>
          <dd className="mt-1 font-medium">
            {data.last_run_at ? fmt(data.last_run_at) : "Has not run yet"}
          </dd>
          {data.last_note && <dd className="mt-1 text-muted">{data.last_note}</dd>}
        </div>
        <div>
          <dt className="text-muted">Claude API key</dt>
          <dd className="mt-1 font-medium">
            {data.runner_has_key === null
              ? "Known after the first run"
              : data.runner_has_key
                ? "Found by the last run"
                : "Missing in the last run"}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Spent this month</dt>
          <dd className="mt-1 font-medium">
            {usd(data.spent_usd)} of {usd(data.budget_usd)}
          </dd>
          <dd className="mt-2">
            <progress
              aria-label="Share of the monthly budget used"
              className="h-2 w-full accent-primary"
              max={budget || 1}
              value={Math.min(spent, budget || 1)}
            />
          </dd>
        </div>
      </dl>

      <section aria-labelledby="nr-flow" className="space-y-2">
        <h3 id="nr-flow" className="font-medium">
          From website to page, last {data.days} days
        </h3>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {flow.map((s, i) => (
            <li key={s.status}>
              <CountButton {...s} onClick={() => show(s.status)} arrow={i < flow.length - 1} />
            </li>
          ))}
        </ol>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {rest.map((s) => (
            <li key={s.status}>
              <CountButton {...s} onClick={() => show(s.status)} />
            </li>
          ))}
        </ul>
        {data.published.length > 0 && (
          <p className="text-sm text-text-2">
            Published:{" "}
            {data.published
              .map((p) => `${KIND[p.kind] ?? p.kind} ${p.count.toLocaleString()}`)
              .join(", ")}
          </p>
        )}
      </section>

      <section aria-labelledby="nr-calls" className="space-y-2">
        <h3 id="nr-calls" className="font-medium">
          Claude API, last {data.days} days
        </h3>
        {data.calls.length === 0 ? (
          <EmptyState title="No AI calls yet." />
        ) : (
          <DataTable caption="Claude API calls by step">
            <thead>
              <tr>
                <th className={th}>Step</th>
                <th className={th}>Model</th>
                <th className={th}>Calls</th>
                <th className={th}>Failed</th>
                <th className={th}>Average time</th>
                <th className={th}>Cost</th>
              </tr>
            </thead>
            <tbody>
              {data.calls.map((c) => (
                <tr key={`${c.stage}-${c.model}`}>
                  <td className={td}>{STEP[c.stage] ?? c.stage}</td>
                  <td className={td}>{c.model}</td>
                  <td className={td}>{c.calls.toLocaleString()}</td>
                  <td className={`${td} ${c.failed ? "text-danger" : ""}`}>{c.failed}</td>
                  <td className={td}>{c.seconds} s</td>
                  <td className={td}>{usd(c.cost_usd)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        {data.call_errors.length > 0 && (
          <details className="card p-4 text-sm">
            <summary className="cursor-pointer font-medium">
              Latest API errors ({data.call_errors.length})
            </summary>
            <ul className="mt-2 space-y-2">
              {data.call_errors.map((e) => (
                <li key={e.at}>
                  <span className="text-muted">
                    {fmt(e.at)}, {STEP[e.stage] ?? e.stage}, {e.model}
                  </span>
                  <br />
                  <span className="break-words">{e.error}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section aria-labelledby="nr-countries" className="space-y-2">
        <h3 id="nr-countries" className="font-medium">
          Countries
        </h3>
        {data.countries.length === 0 ? (
          <EmptyState title="No websites registered yet." />
        ) : (
          <ul className="card divide-y divide-border text-sm">
            {data.countries.map((c) => (
              <li
                key={c.iso2 || "INT"}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <span>
                  <span className="font-medium">{c.name}</span>
                  <span className="block text-muted">
                    {c.on} of {c.total} websites on
                    {c.broken > 0 && `, ${c.broken} failed at the last visit`}
                  </span>
                </span>
                {isAdmin && (
                  <Button
                    variant="secondary"
                    loading={busy === (c.iso2 || "INT")}
                    onClick={() => toggle(c.iso2, c.on ? "pause" : "resume")}
                    aria-label={`${c.on ? "Pause" : "Turn on"} ${c.name}`}
                  >
                    {c.on ? "Pause" : "Turn on"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function CountButton({
  label,
  count,
  onClick,
  arrow = false,
}: {
  label: string;
  count: number;
  onClick: () => void;
  arrow?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="card card-link flex h-full w-full items-start justify-between gap-2 p-3 text-left"
    >
      <span>
        <span className="block text-xl font-medium tabular-nums">{count.toLocaleString()}</span>
        <span className="text-sm text-muted">{label}</span>
      </span>
      {arrow && (
        <ArrowRight size={16} aria-hidden="true" className="mt-1.5 hidden text-muted sm:block" />
      )}
    </button>
  );
}

const STATUS_OPTIONS = [
  ["", "Everything"],
  ["published", "Published"],
  ["held", "Waiting for approval"],
  ["rejected", "Failed the checks"],
  ["failed", "Error"],
  ["skipped", "Not used"],
  ["removed", "Taken down"],
  ["new", "Found"],
  ["read", "Read"],
  ["sorted", "Sorted, waiting to be written"],
] as const;
const PAGE_SIZE = 50;

function ItemsView({
  status,
  setStatus,
  isModerator,
}: {
  status: string;
  setStatus: (s: string) => void;
  isModerator: boolean;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page) });
  if (status) params.set("status", status);
  if (query) params.set("q", query);
  const list = useList<Item>(`/staff/newsroom/items/?${params}`);
  const pages = Math.max(1, Math.ceil((list.count ?? 0) / PAGE_SIZE));
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);

  async function open(id: number) {
    setError(null);
    try {
      setDetail(await apiFetch<ItemDetail>(`/staff/newsroom/items/${id}/`));
    } catch (e) {
      setError(errText(e));
    }
  }
  async function act(item: Item, action: "retry" | "take-down") {
    if (action === "take-down" && !window.confirm(`Take down "${item.title}"?`)) return;
    setBusy(item.id);
    setError(null);
    try {
      await apiSend("POST", `/staff/newsroom/items/${item.id}/${action}/`, {});
      list.reload();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(0);
    }
  }

  return (
    <div className="space-y-3">
      <form
        role="search"
        className="grid items-end gap-3 sm:grid-cols-[14rem_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search.trim());
          setPage(1);
        }}
      >
        <Field id="nr-status" label="Status">
          <Select
            id="nr-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            {STATUS_OPTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="nr-q" label="Title or website">
          <TextInput
            id="nr-q"
            type="search"
            maxLength={80}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {error && <Alert tone="danger">{error}</Alert>}
      <ListShell list={list} empty="Nothing here yet.">
        {(rows) => (
          <ul className="card divide-y divide-border text-sm">
            {rows.map((r) => (
              <li key={r.id} className="space-y-1 p-4">
                <p className="break-words font-medium">{r.title || r.url}</p>
                <p className="text-muted">
                  {[
                    r.status_label,
                    r.kind,
                    r.clinical ? "clinical" : "",
                    r.source,
                    fmt(r.found_at),
                    Number(r.cost_usd) ? usd(r.cost_usd, 3) : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {r.reason && <p className="break-words">{r.reason}</p>}
                {r.link_ok === false && (
                  <p className="text-danger">The original page did not open at the last check.</p>
                )}
                <p className="flex flex-wrap gap-x-4">
                  {r.public_path && (
                    <a href={r.public_path} className={ACTION}>
                      View on the site
                    </a>
                  )}
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className={ACTION}>
                    Original
                  </a>
                  <button type="button" className={ACTION} onClick={() => open(r.id)}>
                    History
                  </button>
                  {isModerator && ["failed", "rejected", "skipped"].includes(r.status) && (
                    <button
                      type="button"
                      className={ACTION}
                      disabled={busy === r.id}
                      onClick={() => act(r, "retry")}
                    >
                      Try again
                    </button>
                  )}
                  {isModerator && r.status === "published" && (
                    <button
                      type="button"
                      className={`${ACTION} text-danger`}
                      disabled={busy === r.id}
                      onClick={() => act(r, "take-down")}
                    >
                      Take down
                    </button>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </ListShell>
      {pages > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span>
            Page {page} of {pages}
          </span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
      <Modal open={!!detail} title="History" onClose={() => setDetail(null)}>
        {detail && (
          <div tabIndex={0} className="max-h-[70vh] space-y-4 overflow-y-auto pr-1 text-sm">
            <p className="break-words font-medium">{detail.title || detail.url}</p>
            <ol className="space-y-2">
              {detail.events.map((e, i) => (
                <li key={i} className="border-l-2 border-border pl-3">
                  <span className={e.ok ? "font-medium" : "font-medium text-danger"}>
                    {STEP[e.stage] ?? e.stage}
                  </span>{" "}
                  <span className="text-muted">{fmt(e.at)}</span>
                  <p className="break-words">{e.message}</p>
                </li>
              ))}
            </ol>
            {detail.calls.length > 0 && (
              <div>
                <p className="font-medium">API calls</p>
                <ul className="mt-1 space-y-1">
                  {detail.calls.map((c, i) => (
                    <li key={i} className={c.ok ? "" : "text-danger"}>
                      {STEP[c.stage] ?? c.stage}, {c.model}: {c.input_tokens.toLocaleString()} in,{" "}
                      {c.output_tokens.toLocaleString()} out, {c.seconds} s, {usd(c.cost_usd, 4)}
                      {c.error && `. ${c.error}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {detail.text && (
              <details>
                <summary className="cursor-pointer font-medium">Text read from the page</summary>
                <p className="mt-2 whitespace-pre-wrap break-words text-text-2">{detail.text}</p>
              </details>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
const ACTION = "inline-flex min-h-11 items-center text-primary underline disabled:opacity-50";

const SOURCE_FIELDS: FieldDef[] = [
  { name: "name", label: "Name" },
  { name: "organization", label: "Organisation shown to readers" },
  { name: "country", label: "Country", type: "select" },
  { name: "url", label: "Address of the news, jobs or notices page", type: "url" },
  {
    name: "type",
    label: "Type",
    type: "select",
    options: [
      ["page", "Web page with links"],
      ["feed", "RSS or Atom feed"],
    ],
  },
  {
    name: "link_pattern",
    label: "Only links matching (optional)",
    hint: "A regular expression, for example /news/",
  },
  {
    name: "vet_only",
    label: "Everything on this site is veterinary",
    type: "checkbox",
    hint: "off = pages without animal-health words are ignored",
  },
  { name: "enabled", label: "On", type: "checkbox" },
];

function SourcesView() {
  const countries = useList<{ id: number; name: string }>("/staff/lookups/countries/");
  const options: [string, string][] = [
    ["", "International"],
    ...(countries.rows ?? []).map((c): [string, string] => [String(c.id), c.name]),
  ];
  return (
    <CrudSection<Source>
      path="/staff/newsroom/sources"
      fields={SOURCE_FIELDS}
      dynamicOptions={{ country: options }}
      defaults={{ type: "page", vet_only: false, enabled: true, country: "", link_pattern: "" }}
      newLabel="Add a website"
      empty="No websites yet."
      caption="Newsroom websites"
      intro="Visited once a day, only where the site's robots.txt allows it. Websites that failed most often come first."
      columns={[
        {
          header: "Website",
          render: (s) => (
            <>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
                {s.name}
              </a>
              <span className="block text-xs text-muted">{s.country_name}</span>
            </>
          ),
        },
        {
          header: "State",
          render: (s) => (
            <>
              {!s.enabled
                ? "Off"
                : s.last_error
                  ? `Failed ${s.consecutive_failures} time(s)`
                  : s.last_ok_at
                    ? "Working"
                    : "Not visited yet"}
              <span className="block text-xs text-muted">
                {s.last_error || (s.last_ok_at ? fmt(s.last_ok_at) : "")}
              </span>
            </>
          ),
        },
        { header: "Published", render: (s) => s.published },
      ]}
    />
  );
}

interface Settings {
  enabled: boolean;
  monthly_budget_usd: string;
  max_articles_per_day: number;
  max_items_per_run: number;
  sort_model: string;
  write_model: string;
  check_model: string;
}
const NUMBERS = [
  [
    "monthly_budget_usd",
    "Monthly budget (USD)",
    "A hard stop: no call is made that could go past it.",
  ],
  ["max_articles_per_day", "Articles per day, at most", "Jobs and scholarships are not counted."],
  ["max_items_per_run", "Pages sorted by AI per day, at most", ""],
] as const;
const MODEL_FIELDS = [
  ["sort_model", "Sorting"],
  ["write_model", "Writing"],
  ["check_model", "Fact check"],
] as const;

function SettingsView() {
  const [form, setForm] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    apiFetch<Settings>("/staff/newsroom/settings/")
      .then(setForm)
      .catch(() => setMsg({ tone: "danger", text: "Could not load the settings." }));
  }, []);
  if (!form)
    return msg ? <Alert tone="danger">{msg.text}</Alert> : <Skeleton className="h-48 w-full" />;
  const set = (k: keyof Settings, v: unknown) => setForm({ ...form, [k]: v });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      setForm(await apiSend<Settings>("PATCH", "/staff/newsroom/settings/", form));
      setMsg({ tone: "ok", text: "Saved. It applies from the next run." });
    } catch (err) {
      setMsg({ tone: "danger", text: errText(err) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="card max-w-2xl space-y-4 p-4">
      <label className="flex min-h-11 items-center gap-3 font-medium">
        <input
          type="checkbox"
          className="size-5"
          checked={form.enabled}
          onChange={(e) => set("enabled", e.target.checked)}
        />
        Collect and publish automatically
      </label>
      <p className="text-sm text-text-2">
        Jobs, scholarships, admissions, events and news go live without a person. Anything clinical
        is written but stays hidden until a vet approves it under Articles &amp; topics.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {NUMBERS.map(([k, label, hint]) => (
          <Field key={k} id={`nr-${k}`} label={label} hint={hint}>
            <TextInput
              id={`nr-${k}`}
              type="number"
              min={0}
              step={k === "monthly_budget_usd" ? "0.01" : 1}
              required
              value={form[k]}
              onChange={(e) => set(k, e.target.value)}
            />
          </Field>
        ))}
        {MODEL_FIELDS.map(([k, label]) => (
          <Field key={k} id={`nr-${k}`} label={`${label} model`}>
            <Select id={`nr-${k}`} value={form[k]} onChange={(e) => set(k, e.target.value)}>
              {MODELS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
        ))}
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Button type="submit" loading={busy}>
        Save
      </Button>
    </form>
  );
}
