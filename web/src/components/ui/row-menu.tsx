"use client";

import { Ellipsis } from "lucide-react";
import { useId, type ReactNode } from "react";
import { usePopover } from "@/components/ui/use-popover";

export interface RowMenuItem {
  label: ReactNode;
  onClick?: () => void;
  /** A link instead of an action. Links to other sites open in a new tab. */
  href?: string;
  danger?: boolean;
  disabled?: boolean;
}

const ITEM =
  "flex min-h-11 w-full items-center rounded-[var(--radius-md)] px-3 text-left text-sm hover:bg-surface-2 disabled:opacity-50";

/**
 * The less used actions of a record behind one button, so a list row stays short. Give it a label
 * that names the record. A text `trigger` replaces the three dots.
 */
export function RowMenu({
  label,
  items,
  trigger,
}: {
  label: string;
  items: RowMenuItem[];
  trigger?: ReactNode;
}) {
  const { open, setOpen, root, panel } = usePopover("end");
  const id = useId();
  if (!items.length) return null;
  const close = () => {
    setOpen(false);
    root.current?.querySelector("button")?.focus();
  };
  return (
    <span ref={root} className="relative inline-block shrink-0 align-middle">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={trigger ? undefined : label}
        onClick={() => setOpen((v) => !v)}
        className={
          trigger
            ? "inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg hover:bg-primary-strong"
            : "inline-flex size-11 items-center justify-center rounded-[var(--radius-md)] text-muted hover:bg-surface-2 hover:text-text lg:size-9"
        }
      >
        {trigger ?? <Ellipsis size={20} aria-hidden="true" />}
      </button>
      {open && (
        <span
          ref={panel}
          id={id}
          popover="manual"
          role="group"
          aria-label={label}
          className="card fixed inset-x-4 bottom-20 top-auto z-40 m-0 block h-fit max-h-[70dvh] w-auto overflow-y-auto p-1.5 text-text shadow-lg sm:inset-x-auto sm:bottom-auto sm:min-w-52 max-sm:backdrop:bg-black/30"
        >
          {items.map((it, i) =>
            it.href ? (
              <a
                key={i}
                href={it.href}
                onClick={() => setOpen(false)}
                {...(/^https?:/i.test(it.href) && {
                  target: "_blank",
                  rel: "noopener noreferrer nofollow",
                })}
                className={ITEM}
              >
                {it.label}
              </a>
            ) : (
              <button
                key={i}
                type="button"
                disabled={it.disabled}
                onClick={() => {
                  close();
                  it.onClick?.();
                }}
                className={`${ITEM} ${it.danger ? "text-danger" : ""}`}
              >
                {it.label}
              </button>
            ),
          )}
        </span>
      )}
    </span>
  );
}
