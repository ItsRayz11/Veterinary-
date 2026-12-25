"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Field, Select, Skeleton, TextInput } from "@/components/ui/forms";
import { Alert } from "@/components/ui/primitives";
import { ClientApiError, apiFetch, apiSend } from "@/lib/client-api";

interface Schedule {
  id: number;
  title: string;
  kind: string;
  species_name: string;
  country: string | null;
  anchor_label: string;
  notes: string;
  steps: { when: string; label: string; note: string }[];
  sources: { id: number; title: string; url: string }[];
}

/** Start a veterinarian-approved schedule: every coming date becomes a reminder. */
export function ScheduleStarter({
  onStarted,
  onCancel,
  onOwn,
}: {
  onStarted: () => void;
  onCancel: () => void;
  /** Opens the ordinary form, for a schedule of one's own. */
  onOwn: () => void;
}) {
  const [all, setAll] = useState<Schedule[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ClientApiError | null>(null);
  useEffect(() => {
    let live = true;
    apiFetch<{ results: Schedule[] }>("/care-schedules/")
      .then((d) => live && setAll(d?.results ?? []))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  const s = all?.find((x) => String(x.id) === id);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const { created } = await apiSend<{ created: number }>(
        "POST",
        "/my/records/start-schedule/",
        { schedule: Number(id), start_on: f.get("start_on"), animal: f.get("animal") },
      );
      if (created) return onStarted();
      setError(new ClientApiError("Every date of this schedule is already past.", 0));
    } catch (err) {
      setError(
        err instanceof ClientApiError ? err : new ClientApiError("Could not save. Try again.", 0),
      );
    }
    setBusy(false);
  }

  const own = (
    <p className="text-sm">
      <button type="button" className="min-h-11 underline" onClick={onOwn}>
        Set your own dates
      </button>{" "}
      with a repeating reminder.
    </p>
  );
  const cancel = (
    <Button type="button" variant="secondary" onClick={onCancel}>
      Cancel
    </Button>
  );
  if (failed) return <Alert tone="danger">Could not load the schedules. {cancel}</Alert>;
  if (!all) return <Skeleton className="h-24 w-full" />;
  if (!all.length)
    return (
      <div className="space-y-2">
        <p>No schedule has been approved by a veterinarian yet.</p>
        {own}
        {cancel}
      </div>
    );
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      {error && (
        <div className="sm:col-span-2">
          <Alert tone="danger">{error.message}</Alert>
        </div>
      )}
      <div className="sm:col-span-2">
        <Field id="cs-plan" label="Schedule">
          <Select id="cs-plan" required value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Choose</option>
            {all.map((x) => (
              <option key={x.id} value={x.id}>
                {x.species_name}: {x.title}
                {x.country ? ` (${x.country})` : ""}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {s && (
        <>
          <Field id="cs-start" label={s.anchor_label} error={error?.fields.start_on}>
            <TextInput
              id="cs-start"
              name="start_on"
              type="date"
              required
              error={error?.fields.start_on}
            />
          </Field>
          <Field id="cs-animal" label="Animal name or tag">
            <TextInput id="cs-animal" name="animal" maxLength={80} autoComplete="off" />
          </Field>
          <div className="space-y-2 text-sm sm:col-span-2">
            <ol className="space-y-1">
              {s.steps.map((x, i) => (
                <li key={i}>
                  <span className="font-medium">{x.when}:</span> {x.label}
                  {x.note && <span className="text-muted"> ({x.note})</span>}
                </li>
              ))}
            </ol>
            {s.notes && <p className="text-muted">{s.notes}</p>}
            {s.sources.map((x) => (
              <p key={x.id} className="text-muted">
                Source:{" "}
                {x.url ? (
                  <a
                    href={x.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="underline"
                  >
                    {x.title}
                  </a>
                ) : (
                  x.title
                )}
              </p>
            ))}
          </div>
        </>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" loading={busy} disabled={!s}>
          Set reminders
        </Button>
        {cancel}
      </div>
      <div className="sm:col-span-2">{own}</div>
    </form>
  );
}
