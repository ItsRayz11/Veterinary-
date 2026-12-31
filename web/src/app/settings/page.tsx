"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SessionSkeleton } from "@/components/session-skeleton";
import { Button } from "@/components/ui/forms";
import { Alert } from "@/components/ui/primitives";
import { SecuritySettings } from "@/components/security-settings";
import { NotificationSettings } from "@/components/notification-settings";
import { apiSend } from "@/lib/client-api";
import { STAFF_ROLES, notifyAuthChanged, useUser } from "@/lib/use-user";

/** Everything about the account in one place; the header only links here. */
export default function SettingsPage() {
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-[30px] sm:text-[40px]">Settings</h1>
      <Account />
      <ul className="card overflow-hidden">
        <Row href="/credits" label="Image and data credits" />
      </ul>
    </div>
  );
}

function Row({ href, label }: { href: string; label: string }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-12 items-center justify-between gap-3 px-4 text-[0.9375rem] font-medium hover:bg-surface-2"
      >
        {label}
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
      </Link>
    </li>
  );
}

function Account() {
  const user = useUser();
  if (user === undefined) return <SessionSkeleton className="h-24 w-full" />;
  if (!user)
    return (
      <Alert tone="info">
        <Link href="/login?next=/settings" className="underline">
          Sign in
        </Link>{" "}
        or{" "}
        <Link href="/register" className="underline">
          register
        </Link>{" "}
        to manage your account.
      </Alert>
    );
  return (
    <ul aria-label="Account" className="card divide-y divide-border">
      <li className="px-4 py-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="text-[0.9375rem] leading-5">
              <span className="font-medium">{user.username}</span>{" "}
              <span className="text-[0.8125rem] text-muted">({user.role})</span>
            </p>
            <p className="text-[0.8125rem] leading-[1.125rem] text-muted">{user.email}</p>
          </div>
          <SignOut />
        </div>
      </li>
      <Row href="/records" label="My records and reminders" />
      {STAFF_ROLES.has(user.role) && <Row href="/admin-panel" label="Review panel" />}
      <li className="empty:hidden">
        <SecuritySettings />
      </li>
      <li className="empty:hidden">
        <NotificationSettings />
      </li>
    </ul>
  );
}

function SignOut() {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <div className="shrink-0 text-right">
      <Button
        variant="secondary"
        loading={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            await apiSend("POST", "/auth/logout");
          } catch {
            return setState("failed");
          }
          notifyAuthChanged();
          router.push("/");
          router.refresh();
        }}
      >
        Sign out
      </Button>
      {state === "failed" && (
        <p role="alert" className="mt-2 max-w-40 text-sm text-danger">
          Could not sign out. Check your connection and try again.
        </p>
      )}
    </div>
  );
}
