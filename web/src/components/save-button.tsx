"use client";

import { Bookmark } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  addRecent,
  savedHref,
  savedOnServer,
  savedSnapshot,
  subscribeSaved,
  toggleSaved,
  type SavedItem,
} from "@/lib/saved";

/** Keeps a medicine in the reader's own list on this device, with a copy that opens offline. */
export function SaveButton({ item }: { item: SavedItem }) {
  const items = useSyncExternalStore(subscribeSaved, savedSnapshot, savedOnServer);
  const [refused, setRefused] = useState(false);
  const { kind, slug, name, note } = item;
  // The button is on every medicine page, so this is also where a visit is remembered.
  useEffect(() => {
    addRecent({ kind, slug, name, note });
  }, [kind, slug, name, note]);
  const saved = !!items?.some((i) => savedHref(i) === savedHref(item));
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={saved}
        aria-label={`Save ${item.name}`}
        disabled={items === null}
        onClick={() => setRefused(!toggleSaved(item))}
        className={`neo inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-md)] px-3 text-sm ${
          saved ? "font-medium text-primary" : ""
        }`}
      >
        <Bookmark size={16} aria-hidden="true" fill={saved ? "currentColor" : "none"} />
        {saved ? "Saved" : "Save"}
      </button>
      <span role="status" className="text-sm text-danger empty:hidden">
        {refused && "This browser does not allow saving."}
      </span>
    </span>
  );
}
