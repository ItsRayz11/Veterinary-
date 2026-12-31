"use client";

import type { ReactNode } from "react";
import { HelpTip } from "@/components/ui/help-tip";

/** Title of a part of a section: its explanation behind (?), its main action at the right. */
export function SubHead({
  title,
  help,
  action,
  id,
}: {
  title: string;
  help?: ReactNode;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <h3 id={id} className="min-w-0 font-semibold">
        {title} {help && <HelpTip label={`About ${title}`}>{help}</HelpTip>}
      </h3>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

const TONE = { ok: "text-ok", warn: "text-warn", danger: "text-danger" } as const;

/** A count on one line. With `onClick` it opens the list it counts. */
export function CountTile({
  label,
  value,
  hint,
  tone,
  onClick,
}: {
  label: string;
  value: number | string;
  hint?: string;
  tone?: keyof typeof TONE;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="min-w-0 text-[0.8125rem] leading-[1.125rem]">
        {label}
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <span
        className={`shrink-0 text-lg font-semibold tabular-nums ${tone ? TONE[tone] : "text-text"}`}
      >
        {typeof value === "number" ? value.toLocaleString() : value}
      </span>
    </>
  );
  const box = "card flex min-h-12 w-full min-w-0 items-center justify-between gap-2 px-3 py-1.5";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${box} card-link h-full text-left`}>
      {body}
    </button>
  ) : (
    <div className={`${box} h-full`}>{body}</div>
  );
}

/** Tiles two to a row on phones, four on a computer. */
export const TILES = "grid grid-cols-2 gap-2 lg:grid-cols-4";

/** Records in one card, a line between them. */
export const ROWS = "card divide-y divide-border overflow-hidden text-sm";
export const ROW = "flex items-start justify-between gap-2 px-3 py-2";
/** Small button at the right of a record; full thumb size on phones. */
export const ROW_BUTTON =
  "inline-flex min-h-11 max-w-36 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border px-3 whitespace-normal text-sm font-medium leading-tight text-primary hover:bg-surface-2 disabled:opacity-50 lg:min-h-9";
