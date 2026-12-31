"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * A small panel that belongs to a button: a sheet at the bottom of a phone, beside the button from
 * 640px on. Escape and a tap outside close it. It opens in the browser's top layer, so a scrolling
 * table never cuts it off. Give the panel `popover="manual"` and render it only while open.
 */
export function usePopover(align: "start" | "end" = "start") {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el || !root.current) return;
    el.showPopover?.();
    if (window.innerWidth < 640) return;
    const at = root.current.getBoundingClientRect();
    const below = at.bottom + 8 + el.offsetHeight <= window.innerHeight;
    const left = align === "end" ? at.right - el.offsetWidth : at.left;
    el.style.left = `${Math.max(16, Math.min(left, window.innerWidth - el.offsetWidth - 24))}px`;
    el.style.top = `${below ? at.bottom + 8 : Math.max(8, at.top - 8 - el.offsetHeight)}px`;
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    const onDown = (e: Event) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (panel.current?.contains(e.target as Node)) return;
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

  return { open, setOpen, root, panel };
}
