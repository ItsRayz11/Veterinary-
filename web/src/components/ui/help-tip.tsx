"use client";

import { useId, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { usePopover } from "@/components/ui/use-popover";

/**
 * Small "(?)" button that opens an accessible popover with the longer explanation.
 * Button + disclosure pattern: aria-expanded, Escape and outside click close it, focus stays on the
 * button. Explanations of what a page is belong here; a warning about the reader's own result (a dose
 * above the sourced maximum, an interaction that was found) stays on the page.
 * The text opens in the browser's top layer, so a scrolling table never cuts it off.
 */
export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const { open, setOpen, root, panel } = usePopover();
  const id = useId();

  return (
    <span ref={root} className="relative inline-block align-middle">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex -m-2.5 min-h-11 min-w-11 items-center justify-center rounded-full text-muted hover:text-text focus-visible:outline-2"
      >
        <CircleHelp size={18} aria-hidden="true" />
      </button>
      {open && (
        <span
          ref={panel}
          popover="manual"
          id={id}
          role="region"
          aria-label={label}
          className="card fixed inset-x-4 bottom-20 top-auto z-40 m-0 block h-fit w-auto p-4 text-left font-sans tracking-normal sm:inset-x-auto sm:bottom-auto sm:w-80 sm:p-3 text-sm font-normal leading-relaxed text-text shadow-lg"
        >
          {children}
        </span>
      )}
    </span>
  );
}
