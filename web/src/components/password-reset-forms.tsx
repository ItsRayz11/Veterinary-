"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Check, Eye, EyeOff, Minus } from "lucide-react";
import { Alert } from "@/components/ui/primitives";
import { Button, Field, TextInput } from "@/components/ui/forms";
import { AuthLayout } from "@/components/auth-form";
import { ClientApiError, apiFetch, apiSend } from "@/lib/client-api";

/** Restarts the card's "refused" nudge and focuses what needs fixing. */
function useRefusal(attempt: number) {
  const cardRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!attempt) return;
    const card = cardRef.current;
    if (card) {
      card.classList.remove("refuse");
      void card.offsetWidth;
      card.classList.add("refuse");
    }
    const firstInvalid = card?.querySelector<HTMLElement>("[aria-invalid='true']");
    (firstInvalid ?? summaryRef.current)?.focus();
  }, [attempt]);
  return { cardRef, summaryRef };
}

/** Step 1: ask for a reset link by email. */
export function ForgotPasswordForm() {
  // undefined = checking, "error" = the check itself failed (not the same as switched off).
  const [available, setAvailable] = useState<boolean | "error" | undefined>(undefined);
  const [check, setCheck] = useState(0);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<ClientApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { cardRef, summaryRef } = useRefusal(attempt);
  const sentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiFetch<{ available: boolean }>("/auth/password-reset")
      .then((r) => setAvailable(typeof r?.available === "boolean" ? r.available : "error"))
      .catch(() => setAvailable("error"));
  }, [check]);
  useEffect(() => {
    if (sent) sentRef.current?.focus();
  }, [sent]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    setBusy(true);
    setError(null);
    try {
      const r = await apiSend<{ detail: string }>("POST", "/auth/password-reset", { email });
      setSent(r?.detail ?? "If an account uses that email, a reset link is on its way.");
    } catch (err) {
      setError(
        err instanceof ClientApiError ? err : new ClientApiError("Something went wrong.", 0),
      );
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  const fe = error?.fields ?? {};
  return (
    <AuthLayout register={false}>
      <div ref={cardRef} className="card p-6 sm:p-8">
        <div className="rise space-y-5">
          <h1 className="text-2xl tracking-tight sm:text-3xl">Reset your password</h1>
          {available === "error" ? (
            <>
              <Alert tone="warn">Could not check right now. Try again in a moment.</Alert>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setAvailable(undefined);
                  setCheck((n) => n + 1);
                }}
              >
                Try again
              </Button>
            </>
          ) : available === false ? (
            <>
              <p className="text-sm text-muted">
                Password reset by email is not switched on yet. Ask a VetSphere administrator to
                reset it for you.
              </p>
              <Link className="text-sm text-primary underline" href="/login">
                Back to sign in
              </Link>
            </>
          ) : sent ? (
            <>
              <div ref={sentRef} tabIndex={-1} className="outline-none" role="status">
                <Alert tone="info">{sent}</Alert>
              </div>
              <p className="text-sm text-muted">
                No email after a few minutes? Check your spam folder, or ask again.
              </p>
              <Link className="text-sm text-primary underline" href="/login">
                Back to sign in
              </Link>
            </>
          ) : (
            <form onSubmit={submit} className="space-y-5" noValidate>
              <p className="text-sm text-muted">
                Enter the email on your account and we will send a link to choose a new password.
              </p>
              {error && !fe.email && (
                <div ref={summaryRef} tabIndex={-1} className="outline-none">
                  <Alert tone="danger">{error.message}</Alert>
                </div>
              )}
              <Field id="email" label="Email" error={fe.email}>
                <TextInput
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  autoFocus
                  error={fe.email}
                />
              </Field>
              <Button type="submit" loading={busy || available === undefined} className="w-full">
                Send reset link
              </Button>
              <p className="text-center text-sm text-muted">
                Remembered it?{" "}
                <Link className="text-primary underline" href="/login">
                  Sign in
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </AuthLayout>
  );
}

/** Step 2: choose a new password from the emailed link. */
const LINK_KEY = "vetsphere-reset-link";
const noSubscribe = () => () => {};

export function ResetPasswordForm({
  uid: uidProp,
  token: tokenProp,
}: {
  uid: string;
  token: string;
}) {
  // The token is a secret: it leaves the address bar, and is kept only for this tab (so a refresh
  // still works) until the password is changed.
  // After a refresh the URL has no link: read the copy kept for this tab. The server snapshot is
  // `undefined`, so server and first browser render match ("Checking your link...").
  const stored = useSyncExternalStore(
    noSubscribe,
    () => sessionStorage.getItem(LINK_KEY),
    () => undefined,
  );
  const link = useMemo(() => {
    if (uidProp && tokenProp) return { uid: uidProp, token: tokenProp };
    if (stored === undefined) return null;
    try {
      return JSON.parse(stored ?? "") as { uid: string; token: string };
    } catch {
      return { uid: "", token: "" };
    }
  }, [uidProp, tokenProp, stored]);
  const uid = link?.uid ?? "";
  const token = link?.token ?? "";
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<ClientApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { cardRef, summaryRef } = useRefusal(attempt);
  const doneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (uidProp && tokenProp) {
      sessionStorage.setItem(LINK_KEY, JSON.stringify({ uid: uidProp, token: tokenProp }));
    }
    window.history.replaceState(null, "", "/reset-password");
  }, [uidProp, tokenProp]);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiSend("POST", "/auth/password-reset/confirm", { uid, token, password });
      sessionStorage.removeItem(LINK_KEY);
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ClientApiError ? err : new ClientApiError("Something went wrong.", 0),
      );
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  const fe = error?.fields ?? {};
  const badLink = Boolean(fe.token || fe.uid) || !uid || !token;
  const checks = [
    { label: "At least 8 characters", met: password.length >= 8 },
    { label: "Not only numbers", met: password.length > 0 && !/^\d+$/.test(password) },
  ];

  return (
    <AuthLayout register={false}>
      <div ref={cardRef} className="card p-6 sm:p-8">
        <div className="rise space-y-5">
          <h1 className="text-2xl tracking-tight sm:text-3xl">Choose a new password</h1>
          {link === null ? (
            <p className="text-sm text-muted" role="status">
              Checking your link…
            </p>
          ) : done ? (
            <>
              <div ref={doneRef} tabIndex={-1} className="outline-none" role="status">
                <Alert tone="info">Password changed. Sign in with your new password.</Alert>
              </div>
              <Link
                href="/login"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-primary px-4 text-sm font-medium text-primary-fg hover:bg-primary-strong"
              >
                Sign in
              </Link>
            </>
          ) : badLink ? (
            <>
              <div ref={summaryRef} tabIndex={-1} className="outline-none">
                <Alert tone="danger">
                  {fe.token ??
                    (fe.uid
                      ? "This reset link is damaged. Ask for a new one."
                      : "This reset link is incomplete. Open the link from the email again.")}
                </Alert>
              </div>
              <Link className="text-sm text-primary underline" href="/forgot-password">
                Ask for a new link
              </Link>
            </>
          ) : (
            <form onSubmit={submit} className="space-y-5" noValidate>
              {error && !fe.password && (
                <div ref={summaryRef} tabIndex={-1} className="outline-none">
                  <Alert tone="danger">{error.message}</Alert>
                </div>
              )}
              <Field id="password" label="New password" error={fe.password}>
                <div className="relative">
                  <TextInput
                    id="password"
                    name="password"
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    error={fe.password}
                    describedById="password-rules"
                    className="pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    aria-pressed={show}
                    aria-controls="password"
                    aria-label="Show password"
                    className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-[var(--radius-md)] text-muted hover:text-text"
                  >
                    {show ? (
                      <EyeOff size={18} strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <Eye size={18} strokeWidth={1.5} aria-hidden="true" />
                    )}
                  </button>
                </div>
                <ul id="password-rules" className="space-y-1 pt-1 text-xs">
                  {checks.map((c) => (
                    <li
                      key={c.label}
                      className={`flex items-center gap-2 transition-colors duration-[var(--dur-fast)] ${c.met ? "text-ok" : "text-muted"}`}
                    >
                      {c.met ? (
                        <Check size={14} strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <Minus size={14} strokeWidth={2} aria-hidden="true" />
                      )}
                      <span>
                        {c.label}
                        <span className="sr-only">{c.met ? ": done" : ": not yet"}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Field>
              <Button type="submit" loading={busy} className="w-full">
                Save new password
              </Button>
            </form>
          )}
        </div>
      </div>
    </AuthLayout>
  );
}
