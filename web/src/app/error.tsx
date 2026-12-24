"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Alert } from "@/components/ui/primitives";
import { reportError } from "@/lib/report-error";

/** The data service sleeps when idle and needs about a minute to wake: four tries cover that. */
const RETRY_MS = 20_000;
const MAX_TRIES = 4;
const KEY = "page-error-tries";

/**
 * Counts a try for this address and says whether it is still allowed. Kept in session storage because
 * each try reloads the page; a count older than five minutes belongs to an earlier outage.
 */
function mayRetry(path: string): boolean {
  try {
    const last = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    const count = last?.path === path && Date.now() - last.at < 300_000 ? last.count : 0;
    if (count >= MAX_TRIES) return false;
    sessionStorage.setItem(KEY, JSON.stringify({ path, count: count + 1, at: Date.now() }));
    return true;
  } catch {
    return false; // No storage to count in: leave it to the button rather than reload for ever.
  }
}

// A reload rather than `retry()`: when the service is still down, `retry()` ends in a reload anyway, and
// that late reload would override a tap on the home link made in the meantime.
const reload = () => window.location.reload();

export default function Error({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    // Only an error from the server (it has a digest) can clear up by asking again.
    if (error.digest) {
      const timer = setTimeout(() => {
        if (mayRetry(window.location.pathname + window.location.search)) reload();
        else report();
      }, RETRY_MS);
      return () => clearTimeout(timer);
    }
    report();

    function report() {
      // A waking or unreachable service is not a bug in our code; what outlasts the tries is reported.
      if (!error.message.includes("unreachable"))
        reportError(
          error,
          error.digest ? `Page error (server digest ${error.digest})` : "Page error",
        );
    }
  }, [error]);
  return (
    <div className="mx-auto max-w-xl space-y-3 pt-8">
      <Alert tone="danger" title="Something went wrong">
        {/* Next.js hides the real message of a server error in production builds, so this text has to
            be useful on its own: say the likely cause and what to do (no claim about unsaved input: this page cannot know). */}
        {error.message.includes("unreachable")
          ? "The data service is currently unreachable. Please try again shortly."
          : "This page could not be loaded. The data service may be temporarily unavailable. Please try again in a moment."}
        {error.digest &&
          " It sleeps when nobody is using it and takes about a minute to wake. This page tries again by itself."}
      </Alert>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={reload}
          className="neo inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium"
        >
          Try again
        </button>
        <Link
          href="/"
          onClick={(e) => {
            // A full page load, so it replaces a reload that is still waiting for the service.
            e.preventDefault();
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            window.location.assign("/");
          }}
          className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm underline"
        >
          Go to the home page
        </Link>
      </div>
    </div>
  );
}
