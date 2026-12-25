"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { NotificationSettings } from "@/components/notification-settings";
import { ScheduleStarter } from "@/components/schedule-starter";
import { KINDS, RecordForm, type SavedRecord } from "@/components/record-form";
import { Button, Skeleton, TextInput } from "@/components/ui/forms";
import { Alert, EmptyState } from "@/components/ui/primitives";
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

  if (user === undefined) return <Skeleton className="h-32 w-full" />;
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
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "reminders"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => {
              setView(v);
              setPage(1);
            }}
            className={`min-h-11 rounded-full border px-4 text-sm ${view === v ? "border-primary bg-primary/10 text-primary" : "border-border"}`}
          >
            {v === "all" ? "All" : `Reminders${data?.due ? ` (${data.due} due)` : ""}`}
          </button>
        ))}
        <div className="min-w-0 flex-1 basis-40">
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
          <>
            <Button onClick={() => setAdding("record")}>Add record</Button>
            <Button variant="secondary" onClick={() => setAdding("schedule")}>
              Vaccination or deworming schedule
            </Button>
          </>
        )}
      </div>
      {adding === "schedule" && (
        <div className="card p-4">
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
        <div className="card p-4">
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
          {!q && "Add a record here, or use “Save to my records” under a calculator result."}
        </EmptyState>
      )}
      {data && data.results.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.results.map((r) => (
            <RecordCard key={r.id} r={r} act={act} />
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
      <NotificationSettings
        showUnavailable
        description="Get one notice on this device each morning when a reminder is due. It never shows what the reminder is about."
      />
    </div>
  );
}

function RecordCard({
  r,
  act,
}: {
  r: SavedRecord;
  act: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [moving, setMoving] = useState(false);
  const due = !!r.remind_on && !r.done_at && r.remind_on <= today();
  const facts = [r.animal, r.species_name, r.age, r.weight].filter(Boolean).join(" · ");
  const url = `/my/records/${r.id}/`;
  return (
    <li className="card flex min-w-0 flex-col gap-2 p-4 text-sm [overflow-wrap:anywhere]">
      <div>
        <h2 className="text-base font-medium">{r.title}</h2>
        <p className="text-muted">
          {KIND[r.kind]} · {day(r.created_at)}
        </p>
      </div>
      {facts && <p>{facts}</p>}
      {r.details.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {r.details.map(([k, v], i) => (
            <div key={i} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.notes && <p className="whitespace-pre-line">{r.notes}</p>}
      {r.remind_on && (
        <p className={due ? "font-medium text-warn" : "text-muted"}>
          {r.done_at
            ? `Reminder done (${day(r.remind_on)})`
            : `${due ? "Due" : "Reminder"} ${day(r.remind_on)}`}
          {!!r.repeat_every && !r.done_at && r.repeat_left !== 0 && `, then ${every(r)}`}
        </p>
      )}
      {moving && (
        <form
          className="flex flex-wrap items-end gap-2"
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
      <div className="mt-auto flex flex-wrap gap-2">
        {r.remind_on && (
          <Button
            variant="secondary"
            onClick={() => act(() => apiSend("PATCH", url, { done: !r.done_at }))}
          >
            {r.done_at ? "Not done" : "Mark done"}
          </Button>
        )}
        {!r.done_at && !moving && !confirming && (
          <Button variant="secondary" onClick={() => setMoving(true)}>
            {r.remind_on ? "Change date" : "Remind me"}
          </Button>
        )}
        {confirming ? (
          <>
            <Button variant="danger" onClick={() => act(() => apiSend("DELETE", url))}>
              Delete for good
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            Delete
          </Button>
        )}
      </div>
    </li>
  );
}
