"use client";

import { Settings } from "lucide-react";
import Link from "next/link";
import { useUser } from "@/lib/use-user";

export function AuthMenu() {
  const user = useUser();
  if (user === undefined) return <span className="h-5 w-16" aria-hidden="true" />;
  if (!user)
    return (
      <div className="flex gap-1 whitespace-nowrap text-sm">
        <Link
          href="/login"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-muted hover:text-text"
        >
          Sign in
        </Link>
        <Link
          href="/register"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 font-medium text-primary"
        >
          Register
        </Link>
      </div>
    );
  // Signed in: the account lives in Settings, never in the header. Phones reach it through More.
  return (
    <Link
      href="/settings"
      aria-label="Settings"
      className="hidden size-11 items-center justify-center rounded-md text-muted hover:text-text lg:inline-flex"
    >
      <Settings size={20} strokeWidth={1.5} aria-hidden="true" />
    </Link>
  );
}
