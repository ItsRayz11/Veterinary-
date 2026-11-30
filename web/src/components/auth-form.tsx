"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { Check, Eye, EyeOff, Minus } from "lucide-react";
import { Alert } from "@/components/ui/primitives";
import { Button, Field, TextInput } from "@/components/ui/forms";
import { SpeciesPhoto, speciesCredit } from "@/components/ui/species-photo";
import { ClientApiError, apiFetch, apiSend } from "@/lib/client-api";
import { safeNext } from "@/lib/safe-next";
import { notifyAuthChanged } from "@/lib/use-user";

const ROLES = [
  { value: "registered", label: "General user", note: "Browse, bookmark and suggest" },
  { value: "student", label: "Veterinary student", note: "Study, mock exams, flashcards" },
  { value: "professional", label: "Veterinary professional", note: "Practising or in industry" },
];

const STAFF_ROLES = ["reviewer", "vet_reviewer", "editor", "moderator", "admin"];

/** What an account adds, in the visitor's words. Each line is a feature that needs signing in. */
const ACCOUNT_USES = [
  "Keep your mock-exam history and bookmarked questions",
  "Suggest a price, job or scholarship; a moderator checks it first",
  "Report an incorrect price or question",
];

/** The password rules the server applies that can be checked while typing. Very common passwords
 *  and ones too close to the username are refused by the server on submit. */
function passwordChecks(pw: string) {
  return [
    { label: "At least 8 characters", met: pw.length >= 8 },
    { label: "Not only numbers", met: pw.length > 0 && !/^\d+$/.test(pw) },
  ];
}

/** Roles chosen here are self-declared; privileged roles are only granted by admins. */
export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [error, setError] = useState<ClientApiError | null>(null);
  const [busy, setBusy] = useState(false);
  // After a correct password, accounts with two-factor on must also enter a code.
  const [needsCode, setNeedsCode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("registered");
  const [attempt, setAttempt] = useState(0);
  // Back from the code step: the credentials form remounts empty, so start typing in Username.
  const [returned, setReturned] = useState(false);
  // "Forgot password?" appears only once email reset is switched on in the API.
  const [resetAvailable, setResetAvailable] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const register = mode === "register";

  const fe = error?.fields ?? {};
  const fieldKeys = Object.keys(fe).filter((k) => k !== "non_field_errors" && k !== "detail");

  useEffect(() => {
    if (register) return;
    apiFetch<{ available: boolean }>("/auth/password-reset")
      .then((r) => setResetAvailable(Boolean(r?.available)))
      .catch(() => setResetAvailable(false));
  }, [register]);

  // A refused submit: nudge the card and move focus to what needs fixing.
  useEffect(() => {
    if (!attempt) return;
    const card = cardRef.current;
    if (card) {
      card.classList.remove("refuse");
      void card.offsetWidth; // restart the animation on every refusal
      card.classList.add("refuse");
    }
    const firstInvalid = card?.querySelector<HTMLElement>("[aria-invalid='true']");
    (firstInvalid ?? summaryRef.current)?.focus();
  }, [attempt]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const payload = Object.fromEntries(
      [...f.entries()].filter(([, v]) => typeof v === "string" && v !== ""),
    );
    setBusy(true);
    setError(null);
    try {
      if (needsCode) {
        await apiSend("POST", "/auth/mfa/verify", { code: payload.code });
      } else {
        const res = await apiSend<{ id?: number; mfa_required?: boolean }>(
          "POST",
          register ? "/auth/register" : "/auth/login",
          payload,
        );
        // A pending second factor replies with only {mfa_required: true}. A signed-in user (which
        // also carries mfa_required for staff who have not enrolled yet) has an id: let them in so
        // they can enrol from their account page instead of being asked for a code they cannot have.
        if (res?.mfa_required && res.id === undefined) {
          setNeedsCode(true);
          return;
        }
      }
      notifyAuthChanged();
      const next = new URLSearchParams(window.location.search).get("next");
      let dest = safeNext(next, window.location.origin);
      // Staff accounts land in the admin panel unless they were sent here from another page.
      if (dest === "/") {
        const me = await apiFetch<{ role?: string }>("/auth/me");
        if (me?.role && STAFF_ROLES.includes(me.role)) dest = "/admin-panel";
      }
      router.push(dest);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ClientApiError ? err : new ClientApiError("Something went wrong.", 0),
      );
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  const summary = error && (fieldKeys.length === 0 || needsCode) && (
    <div ref={summaryRef} tabIndex={-1} className="outline-none">
      <Alert tone="danger">
        {needsCode ? (fe.code ?? fe.detail ?? error.message) : error.message}
      </Alert>
    </div>
  );

  if (needsCode) {
    return (
      <AuthLayout register={false}>
        <div key="code" ref={cardRef} className="card p-6 sm:p-8">
          <form onSubmit={submit} className="rise space-y-5" noValidate>
            <h1 className="text-2xl tracking-tight sm:text-3xl">Two-factor code</h1>
            <p className="text-sm text-muted">
              Enter the 6-digit code from your authenticator app, or one of your recovery codes.
            </p>
            {summary}
            <Field id="code" label="Code">
              <TextInput
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                className="text-center font-mono text-lg! tracking-[0.3em]"
              />
            </Field>
            <Button type="submit" loading={busy} className="w-full">
              Verify and sign in
            </Button>
            <button
              type="button"
              onClick={() => {
                setNeedsCode(false);
                setError(null);
                setPassword("");
                setShowPassword(false);
                setReturned(true);
              }}
              className="w-full text-sm text-primary underline"
            >
              Use a different account
            </button>
          </form>
        </div>
      </AuthLayout>
    );
  }

  const checks = passwordChecks(password);

  return (
    <AuthLayout register={register}>
      <div key="credentials" ref={cardRef} className="card p-6 sm:p-8">
        <form onSubmit={submit} className="rise space-y-5" noValidate>
          <h1 className="text-2xl tracking-tight sm:text-3xl">
            {register ? "Create your account" : "Sign in"}
          </h1>
          <p className="text-sm text-muted">
            {register
              ? "Free. You can browse everything without one."
              : "Use your VetSphere username and password."}
          </p>
          {summary}
          <Field id="username" label="Username" error={fe.username}>
            <TextInput
              id="username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus={returned}
              required
              error={fe.username}
            />
          </Field>
          {register && (
            <Field id="email" label="Email" error={fe.email}>
              <TextInput
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                error={fe.email}
              />
            </Field>
          )}
          <Field id="password" label="Password" error={fe.password}>
            <div className="relative">
              <TextInput
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={register ? "new-password" : "current-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fe.password}
                describedById={register ? "password-rules" : undefined}
                className="pr-12"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-pressed={showPassword}
                aria-controls="password"
                aria-label="Show password"
                className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-[var(--radius-md)] text-muted hover:text-text"
              >
                <span className="relative block size-[18px]" aria-hidden="true">
                  <Eye
                    size={18}
                    strokeWidth={1.5}
                    className={`absolute inset-0 transition-[opacity,scale] duration-[var(--dur-fast)] ease-[var(--ease-out)] ${showPassword ? "scale-75 opacity-0" : "opacity-100"}`}
                  />
                  <EyeOff
                    size={18}
                    strokeWidth={1.5}
                    className={`absolute inset-0 transition-[opacity,scale] duration-[var(--dur-fast)] ease-[var(--ease-out)] ${showPassword ? "opacity-100" : "scale-75 opacity-0"}`}
                  />
                </span>
              </button>
            </div>
            {register && (
              <div id="password-rules" className="pt-1">
                <ul className="space-y-1 text-xs">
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
                <p className="mt-1 text-xs text-muted">
                  Very common passwords, and ones close to your username, are refused.
                </p>
              </div>
            )}
          </Field>
          {!register && resetAvailable && (
            <p className="-mt-3 text-right text-sm">
              <Link className="text-primary underline" href="/forgot-password">
                Forgot password?
              </Link>
            </p>
          )}
          {register && (
            <fieldset className="space-y-2" aria-describedby={fe.role ? "role-err" : "role-hint"}>
              <legend className="text-sm font-medium">I am a</legend>
              <div className="grid gap-2">
                {ROLES.map((r) => (
                  <label
                    key={r.value}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2.5 transition-[border-color,background-color] duration-[var(--dur-fast)] hover:border-muted has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--primary)]"
                  >
                    <input
                      type="radio"
                      name="role"
                      value={r.value}
                      checked={role === r.value}
                      onChange={() => setRole(r.value)}
                      className="size-4 accent-[var(--primary)]"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{r.label}</span>
                      <span className="block text-xs text-muted">{r.note}</span>
                    </span>
                  </label>
                ))}
              </div>
              {fe.role ? (
                <p id="role-err" role="alert" className="text-xs text-danger">
                  {fe.role}
                </p>
              ) : (
                <p id="role-hint" className="text-xs text-muted">
                  Self-declared. Reviewer and admin access is granted separately.
                </p>
              )}
            </fieldset>
          )}
          <Button type="submit" loading={busy} className="w-full">
            {register ? "Create account" : "Sign in"}
          </Button>
          <p className="text-center text-sm text-muted">
            {register ? "Already have an account? " : "New to VetSphere? "}
            <Link className="text-primary underline" href={register ? "/login" : "/register"}>
              {register ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </form>
      </div>
    </AuthLayout>
  );
}

const PHOTO = "buffalo";

/** Form on the left; on wide screens, one licensed photograph and what an account is for. */
export function AuthLayout({ register, children }: { register: boolean; children: ReactNode }) {
  const credit = speciesCredit(PHOTO);
  return (
    <div className="mx-auto grid max-w-5xl items-start gap-10 py-2 sm:py-6 lg:grid-cols-[minmax(0,26rem)_1fr] lg:gap-14">
      <div className="mx-auto w-full max-w-md lg:mx-0">{children}</div>
      <aside className="plate-in hidden lg:block" aria-label="About accounts">
        <figure className="overflow-hidden rounded-[var(--radius-xl)] border border-border">
          <SpeciesPhoto
            slug={PHOTO}
            name="Water buffalo"
            sizes="(min-width: 1024px) 40vw, 0px"
            className="aspect-[5/4]"
          />
          {credit && (
            <figcaption className="bg-surface px-4 py-2 text-xs text-muted">
              Water buffalo. Photo:{" "}
              <a href={credit.page} className="underline" rel="noopener noreferrer">
                {credit.credit}
              </a>
              ,{" "}
              <a href={credit.license_url} className="underline" rel="noopener noreferrer">
                {credit.license}
              </a>
            </figcaption>
          )}
        </figure>
        <div style={{ "--i": 1 } as CSSProperties}>
          <h2 className="mt-6 text-base font-medium">
            {register ? "What an account is for" : "With your account you can"}
          </h2>
          <ul className="mt-2 space-y-2 text-sm text-text-2">
            {ACCOUNT_USES.map((u) => (
              <li key={u} className="border-l-2 border-border pl-3">
                {u}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted">
            The reference itself is open to everyone, signed in or not.
          </p>
        </div>
      </aside>
    </div>
  );
}
