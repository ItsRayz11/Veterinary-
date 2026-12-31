"use client";

import { useState, type FormEvent } from "react";
import { Button, Field, Select, TextInput } from "@/components/ui/forms";
import { Alert } from "@/components/ui/primitives";
import { ClientApiError, apiSend } from "@/lib/client-api";
import { useSpecies } from "@/lib/use-species";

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
  repeat_every: number | null;
  repeat_unit: string;
  repeat_left: number | null;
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
  const animals = useSpecies();
  const [species, setSpecies] = useState(draft?.species ?? "");
  const [busy, setBusy] = useState(false);
  const [repeats, setRepeats] = useState(false);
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
          ...(repeats && {
            repeat_every: Number(text("repeat_every")) || null,
            repeat_unit: text("repeat_unit"),
            repeat_left: text("repeat_left") ? Number(text("repeat_left")) : null,
          }),
          species: species || null,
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
    <form onSubmit={submit} className="pair-grid sm:grid-cols-2" noValidate>
      {error && (
        <div className="col-span-full">
          <Alert tone="danger">{error.message}</Alert>
        </div>
      )}
      <div className="col-span-full">
        <Field id="r-title" label="Title" error={error?.fields.title}>
          <TextInput
            id="r-title"
            name="title"
            defaultValue={draft?.title ?? ""}
            maxLength={160}
            error={error?.fields.title}
          />
        </Field>
      </div>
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
      <Field id="r-species" label="Animal type" error={error?.fields.species}>
        <Select id="r-species" value={species} onChange={(e) => setSpecies(e.target.value)}>
          <option value="">Choose</option>
          {animals.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </Select>
      </Field>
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
        <TextInput id="r-remind" name="remind_on" type="date" error={error?.fields.remind_on} />
      </Field>
      <div className="space-y-2 col-span-full">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={repeats}
            onChange={(e) => setRepeats(e.target.checked)}
            className="size-4"
          />
          Repeat this reminder
        </label>
        {repeats && (
          <div className="pair-grid sm:grid-cols-3">
            <Field id="r-every" label="Every" error={error?.fields.repeat_every}>
              <TextInput
                id="r-every"
                name="repeat_every"
                type="number"
                min={1}
                max={1000}
                error={error?.fields.repeat_every}
              />
            </Field>
            <Field id="r-unit" label="Period">
              <Select id="r-unit" name="repeat_unit" defaultValue="month">
                <option value="day">Days</option>
                <option value="week">Weeks</option>
                <option value="month">Months</option>
                <option value="year">Years</option>
              </Select>
            </Field>
            <div className="max-sm:col-span-full">
              <Field
                id="r-left"
                label="Repeats after the first"
                hint="Leave empty to repeat until you delete it."
              >
                <TextInput
                  id="r-left"
                  name="repeat_left"
                  type="number"
                  min={0}
                  max={1000}
                  hint="Leave empty to repeat until you delete it."
                />
              </Field>
            </div>
          </div>
        )}
      </div>
      <div className="col-span-full">
        <Field id="r-notes" label="Notes">
          <textarea
            id="r-notes"
            name="notes"
            rows={2}
            maxLength={4000}
            className="neo-inset w-full rounded-[var(--radius-md)] border border-border px-3 py-2 text-sm focus:border-primary"
          />
        </Field>
      </div>
      <div className="flex gap-2 col-span-full">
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
