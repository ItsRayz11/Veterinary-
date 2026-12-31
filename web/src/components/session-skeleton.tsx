"use client";

import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/forms";

const SLOW_MS = 4_000;

/** Placeholder while we ask who is signed in. A long wait means the API is waking, so it says so. */
export function SessionSkeleton({ className }: { className: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="space-y-2">
      <p role="status" className="text-sm text-text-2">
        {slow && "Waking the server. This can take about a minute after a quiet spell."}
      </p>
      <Skeleton className={className} />
    </div>
  );
}
