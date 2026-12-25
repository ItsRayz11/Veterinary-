"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";

/**
 * Small "(?)" button that opens an accessible popover with the longer explanation.
 * Button + disclosure pattern: aria-expanded, Escape and outside click close it, focus stays on the
 * button. Explanations of what a page is belong here; a warning about the reader's own result (a dose
 * above the sourced maximum, an interaction that was found) stays on the page.
 * The text opens in the browser's top layer, so a scrolling table never cuts it off.
 */
export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);

  // A bottom sheet on phones (from the classes); from 640px on, beside the button.
  useLayoutEffect(() => {
    const el = tip.current;
    if (!open || !el || !root.current) return;
    el.showPopover?.();
    if (window.innerWidth < 640) return;
    const at = root.current.getBoundingClientRect();
    const below = at.bottom + 8 + el.offsetHeight <= window.innerHeight;
    el.style.left = `${Math.max(16, Math.min(at.left, window.innerWidth - el.offsetWidth - 24))}px`;
    el.style.top = `${below ? at.bottom + 8 : Math.max(8, at.top - 8 - el.offsetHeight)}px`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: Event) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onScroll = () => {
      if (window.innerWidth >= 640) setOpen(false); // it would no longer be beside its button
    };
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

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
          ref={tip}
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
