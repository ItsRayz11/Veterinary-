"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Skeleton } from "@/components/ui/forms";
import { Alert, Section } from "@/components/ui/primitives";
import { SecuritySettings } from "@/components/security-settings";
import { NotificationSettings } from "@/components/notification-settings";
import { apiSend } from "@/lib/client-api";
import { STAFF_ROLES, notifyAuthChanged, useUser } from "@/lib/use-user";

const LINKS = [{ href: "/credits", label: "Image and data credits" }];

/** Everything about the account in one place; the header only links here. */
export default function SettingsPage() {
  return (
    <div className="max-w-2xl space-y-8">
      <h1 className="text-[30px] sm:text-[40px]">Settings</h1>
      <Account />
      <Section id="about" title="About this site">
        <ul className="card divide-y divide-border">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="flex min-h-12 items-center px-4 hover:bg-surface-2">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Account() {
  const user = useUser();
  if (user === undefined) return <Skeleton className="h-24 w-full max-w-sm" />;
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
    <Section id="account" title="Account">
      <div className="space-y-4">
        <dl className="space-y-1 text-sm">
          <div>
            <dt className="inline text-muted">Username: </dt>
            <dd className="inline">{user.username}</dd>
          </div>
          <div>
            <dt className="inline text-muted">Email: </dt>
            <dd className="inline">{user.email}</dd>
          </div>
          <div>
            <dt className="inline text-muted">Role: </dt>
            <dd className="inline">{user.role}</dd>
          </div>
        </dl>
        <Link href="/records" className="inline-block text-primary underline">
          My records and reminders
        </Link>
        <SecuritySettings />
        <NotificationSettings />
        {STAFF_ROLES.has(user.role) && (
          <Link href="/admin-panel" className="text-primary underline">
            Open review panel
          </Link>
        )}
        <div>
          <SignOut />
        </div>
      </div>
    </Section>
  );
}

function SignOut() {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <>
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
        <p role="alert" className="mt-2 text-sm text-danger">
          Could not sign out. Check your connection and try again.
        </p>
      )}
    </>
  );
}
