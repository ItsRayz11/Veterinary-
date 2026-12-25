"use client";

import { useState, type FormEvent } from "react";
import { Button, Field, Select, TextInput } from "@/components/ui/forms";
import { Alert } from "@/components/ui/primitives";
import { ClientApiError, apiSend } from "@/lib/client-api";

export const KINDS = [
  ["dose", "Dose"],
  ["calculation", "Calculation"],
  ["withdrawal", "Withdrawal"],
  ["vaccination", "Vaccination"],
  ["deworming", "Deworming"],
  ["follow_up", "Follow-up"],
  ["note", "Note"],
] as const;

export interface RecordDraft {
  kind: string;
  title: string;
  species?: string;
  weight?: string;
  details?: [string, string][];
}
export interface SavedRecord {
  id: number;
  kind: string;
  title: string;
  animal: string;
  species_name: string | null;
  age: string;
  weight: string;
  details: [string, string][];
  notes: string;
  remind_on: string | null;
  done_at: string | null;
  created_at: string;
}

/** One form for new records, prefilled when it comes from a calculator. */
export function RecordForm({
  draft,
  onSaved,
  onCancel,
}: {
  draft?: RecordDraft;
  onSaved: (r: SavedRecord) => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ClientApiError | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    setBusy(true);
    setError(null);
    try {
      onSaved(
        await apiSend<SavedRecord>("POST", "/my/records/", {
          kind: draft?.kind ?? text("kind"),
          title: text("title"),
          animal: text("animal"),
          age: text("age"),
          weight: text("weight"),
          notes: text("notes"),
          remind_on: text("remind_on") || null,
          species: draft?.species || null,
          details: draft?.details ?? [],
        }),
      );
    } catch (err) {
      setError(
        err instanceof ClientApiError ? err : new ClientApiError("Could not save. Try again.", 0),
      );
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" noValidate>
      {error && (
        <div className="sm:col-span-2">
          <Alert tone="danger">{error.message}</Alert>
        </div>
      )}
      <Field id="r-title" label="Title" error={error?.fields.title}>
        <TextInput
          id="r-title"
          name="title"
          defaultValue={draft?.title ?? ""}
          maxLength={160}
          error={error?.fields.title}
        />
      </Field>
      {!draft && (
        <Field id="r-kind" label="Type">
          <Select id="r-kind" name="kind" defaultValue="follow_up">
            {KINDS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field id="r-animal" label="Animal name or tag">
        <TextInput id="r-animal" name="animal" maxLength={80} autoComplete="off" />
      </Field>
      <Field id="r-age" label="Age">
        <TextInput id="r-age" name="age" maxLength={40} placeholder="3 years" />
      </Field>
      <Field id="r-weight" label="Weight">
        <TextInput
          id="r-weight"
          name="weight"
          maxLength={40}
          defaultValue={draft?.weight ?? ""}
          placeholder="12 kg"
        />
      </Field>
      <Field id="r-remind" label="Remind me on" error={error?.fields.remind_on}>
        <TextInput id="r-remind" name="remind_on" type="date" />
      </Field>
      <div className="sm:col-span-2">
        <Field id="r-notes" label="Notes">
          <textarea
            id="r-notes"
            name="notes"
            rows={3}
            maxLength={4000}
            className="neo-inset w-full rounded-[var(--radius-md)] border border-border px-3 py-2 text-sm focus:border-primary"
          />
        </Field>
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" loading={busy}>
          Save
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
