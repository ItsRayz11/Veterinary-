"use client";

import Link from "next/link";
import { useState } from "react";
import { RecordForm, type RecordDraft } from "@/components/record-form";
import { Button } from "@/components/ui/forms";
import { useUser } from "@/lib/use-user";

/** "Save" under a calculator result: keeps the shown values in the person's own records. */
export function SaveRecord({ draft }: { draft: RecordDraft }) {
  const user = useUser();
  const [open, setOpen] = useState(false);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const key = JSON.stringify(draft);
  if (user === undefined) return null;
  if (!user)
    return (
      <p className="text-sm text-muted">
        <Link href="/login?next=/records" className="underline">
          Sign in
        </Link>{" "}
        to save results and set reminders.
      </p>
    );
  if (savedKey === key)
    return (
      <p className="text-sm" role="status">
        Saved.{" "}
        <Link href="/records" className="underline">
          Open my records
        </Link>
      </p>
    );
  if (!open)
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Save to my records
      </Button>
    );
  return (
    <div className="card p-4">
      <RecordForm
        draft={draft}
        onCancel={() => setOpen(false)}
        onSaved={() => {
          setSavedKey(key);
          setOpen(false);
        }}
      />
    </div>
  );
}
