"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { EmptyState } from "@/components/ui/primitives";
import { savedHref, savedOnServer, savedSnapshot, subscribeSaved, toggleSaved } from "@/lib/saved";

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
        <li key={savedHref(i)} className="flex items-center">
          <Link
            href={savedHref(i)}
            prefetch={false}
            className="min-w-0 flex-1 px-4 py-2.5 hover:bg-surface-2 active:bg-surface-2"
          >
            <span className="block break-words font-medium">{i.name}</span>
            <span className="block text-sm text-muted">{i.note || "Generic medicine"}</span>
          </Link>
          <button
            type="button"
            aria-label={`Remove ${i.name}`}
            onClick={() => toggleSaved(i)}
            className="inline-flex size-11 shrink-0 items-center justify-center text-muted hover:text-text"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
