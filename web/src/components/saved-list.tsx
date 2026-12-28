"use client";

import Link from "next/link";
import { NotebookPen, X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/forms";
import { EmptyState } from "@/components/ui/primitives";
import {
  MAX_NOTE,
  clearRecent,
  recentSnapshot,
  savedHref,
  savedOnServer,
  savedSnapshot,
  setNote,
  subscribeSaved,
  toggleSaved,
  type SavedItem,
} from "@/lib/saved";

const ICON_BUTTON =
  "inline-flex size-11 shrink-0 items-center justify-center text-muted hover:text-text";

/** The saved medicines, newest first. `quiet` shows nothing at all when the list is empty. */
export function SavedList({ quiet = false }: { quiet?: boolean }) {
  const items = useSyncExternalStore(subscribeSaved, savedSnapshot, savedOnServer);
  if (items === null) return null;
  if (!items.length)
    return quiet ? null : (
      <EmptyState title="Nothing saved yet.">
        Open a medicine or a brand and choose Save.{" "}
        <Link href="/search" className="underline">
          Search medicines
        </Link>
      </EmptyState>
    );
  return (
    <ul aria-label="Saved medicines" className="card divide-y divide-border overflow-hidden">
      {items.map((i) => (
        <SavedRow key={savedHref(i)} item={i} />
      ))}
    </ul>
  );
}

function ItemLink({ item }: { item: SavedItem }) {
  return (
    <Link
      href={savedHref(item)}
      prefetch={false}
      className="min-w-0 flex-1 px-4 py-2.5 hover:bg-surface-2 active:bg-surface-2"
    >
      <span className="block break-words font-medium">{item.name}</span>
      <span className="block text-sm text-muted">{item.note || "Generic medicine"}</span>
    </Link>
  );
}

function SavedRow({ item }: { item: SavedItem }) {
  const [draft, setDraft] = useState<string | null>(null); // null while not editing
  const [refused, setRefused] = useState(false);
  const id = `note-${item.kind}-${item.slug}`;
  return (
    <li>
      <div className="flex items-center">
        <ItemLink item={item} />
        <button
          type="button"
          aria-label={`${item.mine ? "Edit" : "Add"} your note on ${item.name}`}
          aria-expanded={draft !== null}
          onClick={() => setDraft(draft === null ? (item.mine ?? "") : null)}
          className={ICON_BUTTON}
        >
          <NotebookPen size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={`Remove ${item.name}`}
          onClick={() => toggleSaved(item)}
          className={ICON_BUTTON}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {draft === null && item.mine && (
        <p className="whitespace-pre-wrap break-words px-4 pb-3 text-sm text-text-2">{item.mine}</p>
      )}
      {draft !== null && (
        <form
          className="space-y-2 px-4 pb-4"
          onSubmit={(e) => {
            e.preventDefault();
            const ok = setNote(item, draft);
            setRefused(!ok);
            if (ok) setDraft(null);
          }}
        >
          <label htmlFor={id} className="block text-sm font-medium">
            Your note
          </label>
          <textarea
            id={id}
            rows={3}
            maxLength={MAX_NOTE}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="neo-inset w-full rounded-[var(--radius-md)] border border-border p-3 text-base lg:text-sm"
          />
          <div className="flex gap-2">
            <Button type="submit">Save note</Button>
            <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
          <p role="status" className="text-sm text-danger empty:hidden">
            {refused && "This browser does not allow saving."}
          </p>
        </form>
      )}
    </li>
  );
}

/** The last medicine pages opened on this device, without the saved ones listed above them. */
export function RecentList() {
  const recent = useSyncExternalStore(subscribeSaved, recentSnapshot, savedOnServer);
  const saved = useSyncExternalStore(subscribeSaved, savedSnapshot, savedOnServer);
  const listed = new Set(saved?.map(savedHref));
  const items = recent?.filter((i) => !listed.has(savedHref(i)));
  if (!items?.length) return null;
  return (
    <section aria-labelledby="recent-h" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <h2 id="recent-h" className="text-lg font-medium">
          Recently viewed
        </h2>
        <button
          type="button"
          onClick={() => clearRecent()}
          className="min-h-11 px-2 text-sm text-text-2 underline"
        >
          Clear
        </button>
      </div>
      <ul aria-label="Recently viewed" className="card divide-y divide-border overflow-hidden">
        {items.map((i) => (
          <li key={savedHref(i)} className="flex">
            <ItemLink item={i} />
          </li>
        ))}
      </ul>
    </section>
  );
}
