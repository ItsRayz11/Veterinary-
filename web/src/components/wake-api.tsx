"use client";

import { useEffect } from "react";

const EVERY_MS = 10 * 60_000;
const EVENTS = ["pointerdown", "pointermove", "keydown", "scroll"] as const;

/**
 * The API's free host sleeps after about 15 idle minutes and takes about a minute to wake. The first
 * thing a visitor does on a page wakes it, so it is ready sooner for a search or sign-in. Only real
 * use triggers this: no timer keeps the API awake, and a crawler that just loads pages never wakes it
 * (docs/HOSTING.md).
 */
export function WakeApi() {
  useEffect(() => {
    let last = -Infinity;
    const wake = () => {
      const now = performance.now();
      if (now - last < EVERY_MS) return;
      last = now;
      fetch("/api/v1/health").catch(() => {}); // Only a nudge: real requests report their own errors.
    };
    EVENTS.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => EVENTS.forEach((e) => window.removeEventListener(e, wake));
  }, []);
  return null;
}
