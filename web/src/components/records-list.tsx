"use client";

import { ChevronDown, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SessionSkeleton } from "@/components/session-skeleton";
import { NotificationSettings } from "@/components/notification-settings";
import { ScheduleStarter } from "@/components/schedule-starter";
import { KINDS, RecordForm, type SavedRecord } from "@/components/record-form";
import { Button, Skeleton, TextInput } from "@/components/ui/forms";
import { Alert, EmptyState } from "@/components/ui/primitives";
import { RowMenu } from "@/components/ui/row-menu";
import { apiFetch, apiSend } from "@/lib/client-api";
import { useUser } from "@/lib/use-user";

interface Page {
  results: SavedRecord[];
  has_more: boolean;
  due: number;
}
const KIND = Object.fromEntries(KINDS);
const today = () => new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
const day = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00` : iso).toLocaleDateString(undefined, {
    dateStyle: "medium",
  });

const every = (r: SavedRecord) =>
  `every ${r.repeat_every === 1 ? r.repeat_unit : `${r.repeat_every} ${r.repeat_unit}s`}${
    r.repeat_left ? `, ${r.repeat_left} more` : ""
  }`;

/** The signed-in person's own records and reminders. */
export function RecordsList() {
  const user = useUser();
  const [view, setView] = useState<"all" | "reminders">("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<"record" | "schedule" | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const signedIn = !!user;

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    const t = setTimeout(
      () => {
        const p = new URLSearchParams({ view, q, page: String(page) });
        apiFetch<Page>(`/my/records/?${p}`)
          .then((d) => {
            if (!live) return;
            setData(d);
            setError(null);
          })
          .catch(() => live && setError("Could not load your records."));
      },
      q ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [signedIn, view, q, page, version]);

  if (user === undefined) return <SessionSkeleton className="h-32 w-full" />;
  if (!user)
    return (
      <Alert tone="info">
        <Link href="/login?next=/records" className="underline">
          Sign in
        </Link>{" "}
        to save calculations, notes and reminders.
      </Alert>
    );

  async function act(fn: () => Promise<unknown>) {
    try {
      await fn();
      setError(null);
      reload();
    } catch {
      setError("That did not work. Please try again.");
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
        {(["all", "reminders"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => {
              setView(v);
              setPage(1);
            }}
            className={`min-h-11 rounded-[var(--radius-md)] border px-4 text-sm ${view === v ? "border-primary bg-primary/10 font-medium text-primary" : "border-border"}`}
          >
            {v === "all" ? "All" : `Reminders${data?.due ? ` (${data.due} due)` : ""}`}
          </button>
        ))}
        <div className="col-span-2 flex min-w-0 flex-1 gap-2">
          <div className="min-w-0 flex-1">
            <TextInput
              id="record-search"
              type="search"
              aria-label="Search my records"
              placeholder="Search"
              value={q}
              maxLength={100}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {!adding && (
            <RowMenu
              label="Add"
              trigger={
                <>
                  <Plus size={18} aria-hidden="true" /> Add
                </>
              }
              items={[
                { label: "Record or reminder", onClick: () => setAdding("record") },
                {
                  label: "Vaccination or deworming schedule",
                  onClick: () => setAdding("schedule"),
                },
              ]}
            />
          )}
        </div>
      </div>
      {adding === "schedule" && (
        <div className="card p-3">
          <ScheduleStarter
            onCancel={() => setAdding(null)}
            onOwn={() => setAdding("record")}
            onStarted={() => {
              setAdding(null);
              setView("reminders");
              setPage(1);
              reload();
            }}
          />
        </div>
      )}
      {adding === "record" && (
        <div className="card p-3">
          <RecordForm
            onCancel={() => setAdding(null)}
            onSaved={() => {
              setAdding(null);
              reload();
            }}
          />
        </div>
      )}
      {!data && !error && <Skeleton className="h-32 w-full" />}
      {data && data.results.length === 0 && (
        <EmptyState
          title={
            q ? "No match." : view === "reminders" ? "No reminders waiting." : "Nothing saved yet."
          }
        >
          {!q && "Add one here, or use “Save to my records” under a calculator result."}
        </EmptyState>
      )}
      {data && data.results.length > 0 && (
        <ul className="card divide-y divide-border">
          {data.results.map((r) => (
            <RecordRow key={r.id} r={r} act={act} />
          ))}
        </ul>
      )}
      {(page > 1 || data?.has_more) && (
        <div className="flex gap-2">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button variant="secondary" disabled={!data?.has_more} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
      <div className="card empty:hidden">
        <NotificationSettings
          showUnavailable
          title="Reminder notices"
          description="One notice on this device each morning when a reminder is due."
          help="It never shows what the reminder is about. You can turn it off at any time."
        />
      </div>
    </div>
  );
}

function RecordRow({
  r,
  act,
}: {
  r: SavedRecord;
  act: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [open, setOpen] = useState(false);
  const due = !!r.remind_on && !r.done_at && r.remind_on <= today();
  const facts = [
    KIND[r.kind],
    r.animal,
    r.species_name,
    r.age,
    r.weight,
    !r.remind_on && day(r.created_at),
  ]
    .filter(Boolean)
    .join(" · ");
  const url = `/my/records/${r.id}/`;
  // Amounts stay in sight; the notes, a long calculation and the saved date open from the title.
  const shown = r.details.slice(0, 3);
  const markDone = () => void act(() => apiSend("PATCH", url, { done: !r.done_at }));
  const title = (
    <span className="text-[0.9375rem] font-medium leading-5">
      {r.title}
      <ChevronDown
        size={16}
        aria-hidden="true"
        className={`ml-1 inline text-muted ${open ? "rotate-180" : ""}`}
      />
    </span>
  );
  return (
    <li className="min-w-0 px-3 py-2 text-[0.8125rem] leading-[1.125rem] [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-start justify-end gap-x-2">
        <div className="min-w-0 flex-1 basis-36">
          <h2 className="font-sans">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="-my-3 min-h-11 w-full py-3 text-left"
            >
              {title}
            </button>
          </h2>
          <p className="text-muted">{facts}</p>
          {shown.length > 0 && !open && (
            <p>
              {shown.map(([k, v], i) => (
                <span key={i}>
                  {i > 0 && " · "}
                  <span className="text-muted">{k}</span> {v}
                </span>
              ))}
            </p>
          )}
          {r.remind_on && (
            <p className={due ? "font-medium text-warn" : "text-text-2"}>
              {r.done_at
                ? `Reminder done (${day(r.remind_on)})`
                : `${due ? "Due" : "Reminder"} ${day(r.remind_on)}`}
              {!!r.repeat_every && !r.done_at && r.repeat_left !== 0 && `, then ${every(r)}`}
            </p>
          )}
        </div>
        <div className="flex max-w-full items-start gap-x-2">
          {due && !moving && !confirming && (
            <Button variant="secondary" className="shrink-0 !px-3" onClick={markDone}>
              Mark done
            </Button>
          )}
          {!moving && !confirming && (
            <RowMenu
              label={`Actions for ${r.title}`}
              items={[
                ...(r.remind_on && !due
                  ? [{ label: r.done_at ? "Not done" : "Mark done", onClick: markDone }]
                  : []),
                ...(r.done_at
                  ? []
                  : [
                      {
                        label: r.remind_on ? "Change date" : "Remind me",
                        onClick: () => setMoving(true),
                      },
                    ]),
                { label: "Delete", danger: true, onClick: () => setConfirming(true) },
              ]}
            />
          )}
        </div>
      </div>
      {open && (
        <div className="space-y-1 pt-1.5 text-sm">
          {r.details.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
              {r.details.map(([k, v], i) => (
                <div key={i} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {r.notes && <p className="whitespace-pre-line">{r.notes}</p>}
          <p className="text-muted">Saved {day(r.created_at)}</p>
        </div>
      )}
      {moving && (
        <form
          className="flex flex-wrap items-end gap-2 pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            const remind_on = String(new FormData(e.currentTarget).get("remind_on"));
            void act(() => apiSend("PATCH", url, { remind_on })).then(() => setMoving(false));
          }}
        >
          <div className="min-w-0 flex-1 basis-40">
            <TextInput
              id={`move-${r.id}`}
              name="remind_on"
              type="date"
              required
              autoFocus
              aria-label={`Reminder date for ${r.title}`}
              defaultValue={r.remind_on ?? ""}
            />
          </div>
          <Button type="submit">Save date</Button>
          <Button type="button" variant="secondary" onClick={() => setMoving(false)}>
            Cancel
          </Button>
        </form>
      )}
      {confirming && (
        <div className="flex gap-2 pt-2">
          <Button variant="danger" onClick={() => act(() => apiSend("DELETE", url))}>
            Delete for good
          </Button>
          <Button variant="secondary" autoFocus onClick={() => setConfirming(false)}>
            Keep
          </Button>
        </div>
      )}
    </li>
  );
}
