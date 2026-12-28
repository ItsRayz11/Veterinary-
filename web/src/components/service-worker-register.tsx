"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { CALCULATOR_SLUGS, SPECIAL_SLUGS } from "@/lib/calc/slugs";
import { tellWorker } from "@/lib/saved";

/**
 * Registers the service worker in production, asks it to keep the calculators and the saved list
 * offline, and tells it which medicine page is open: a link inside the site does not load a whole
 * page, so the worker would never see it.
 */
export function ServiceWorkerRegister() {
  const pathname = usePathname();
  useEffect(() => {
    if (/^\/(drugs|products|indications)\/[^/]+$/.test(pathname)) tellWorker("VISITED", [pathname]);
  }, [pathname]);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        if (cancelled) return;
        reg.active?.postMessage({
          type: "PRECACHE",
          urls: ["/offline", "/saved", "/calculators"].concat(
            [...SPECIAL_SLUGS, ...CALCULATOR_SLUGS].map((slug) => `/calculators/${slug}`),
          ),
        });
      })
      .catch(() => {
        // Offline support is an enhancement; the site works without it.
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
