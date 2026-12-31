"use client";

import { useState, type ReactNode } from "react";

/** Rows a stacked table shows on a phone before "Show all". Keep in step with .rows-collapsed. */
export const PHONE_ROWS = 12;

/**
 * Keeps a long table short on phones: the first rows, then a button for the rest. Every row is in
 * the page either way, and wider screens always show the whole table.
 */
export function CollapsibleRows({
  count,
  limit = PHONE_ROWS,
  children,
}: {
  count: number;
  /** Lists up to this long are never shortened. */
  limit?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (count <= limit) return children;
  return (
    <div>
      <div className={open ? "" : "rows-collapsed"}>{children}</div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="neo mt-2 min-h-11 w-full rounded-[var(--radius-md)] px-4 text-sm font-medium text-primary sm:hidden"
      >
        {open ? "Show fewer" : `Show all ${count}`}
      </button>
    </div>
  );
}
