"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Alert } from "@/components/ui/primitives";
import { Button, Field, TextInput } from "@/components/ui/forms";
import { HelpTip } from "@/components/ui/help-tip";
import { ClientApiError, apiFetch, apiSend } from "@/lib/client-api";
import { notifyAuthChanged } from "@/lib/use-user";

interface Status {
  enabled: boolean;
  verified: boolean;
  recovery_codes_left: number;
}

const message = (e: unknown) =>
  e instanceof ClientApiError
    ? (e.fields.code ?? e.fields.detail ?? e.message)
    : "Something went wrong.";

/** Two-factor authentication: turn on, recovery codes, turn off. */
export function SecuritySettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [manage, setManage] = useState(false);

  useEffect(() => {
    let live = true;
    apiFetch<Status>("/auth/mfa/status")
      .then((s) => live && setStatus(s))
      .catch(() => live && setError("Could not load security settings."));
    return () => {
      live = false;
    };
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const start = () =>
    run(async () =>
      setSetup(await apiSend<{ secret: string; otpauth_uri: string }>("POST", "/auth/mfa/setup")),
    );

  const confirm = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "");
    return run(async () => {
      const r = await apiSend<Status & { recovery_codes: string[] }>("POST", "/auth/mfa/confirm", {
        code,
      });
      setStatus(r);
      setCodes(r.recovery_codes);
      setSetup(null);
      notifyAuthChanged();
    });
  };

  const withCode =
    (path: string, after: (r: Status & { recovery_codes?: string[] }) => void) =>
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const code = String(new FormData(e.currentTarget).get("code") ?? "");
      return run(async () => {
        after(await apiSend<Status & { recovery_codes?: string[] }>("POST", path, { code }));
        notifyAuthChanged();
      });
    };

  if (!status)
    return error ? (
      <div className="p-3">
        <Alert tone="danger">{error}</Alert>
      </div>
    ) : null;

  const code = (id: string, label: string, button: ReactNode) => (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <Field id={id} label={label}>
          <TextInput
            id={id}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
          />
        </Field>
      </div>
      {button}
    </div>
  );
  const left = status.recovery_codes_left;

  return (
    <section aria-labelledby="mfa-h" className="space-y-3 px-4 py-2.5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="mfa-h" className="text-[0.9375rem] font-medium leading-5">
            Two-factor sign-in{" "}
            <HelpTip label="About two-factor sign-in">
              Optional. Asks for a code from your phone each time you sign in. Works with Google
              Authenticator, Authy, Microsoft Authenticator and 1Password.
            </HelpTip>
          </h2>
          <p className="text-[0.8125rem] leading-[1.125rem] text-muted">
            {status.enabled
              ? `On. ${left} recovery code${left === 1 ? "" : "s"} left.`
              : "Optional. A code from your phone when you sign in."}
          </p>
        </div>
        {!status.enabled && !setup && (
          <Button variant="secondary" className="shrink-0" loading={busy} onClick={start}>
            Set up<span className="sr-only"> two-factor</span>
          </Button>
        )}
        {status.enabled && !codes && (
          <Button
            variant="secondary"
            className="shrink-0"
            aria-expanded={manage}
            onClick={() => setManage(!manage)}
          >
            {manage ? "Close" : "Manage"}
            <span className="sr-only"> two-factor</span>
          </Button>
        )}
      </div>
      {error && <Alert tone="danger">{error}</Alert>}

      {codes && (
        <Alert tone="warn" title="Save your recovery codes now">
          <p>Each code works once if you lose your phone. They are not shown again.</p>
          <ul className="mt-2 grid grid-cols-2 gap-1 font-mono text-sm">
            {codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <Button variant="secondary" className="mt-3" onClick={() => setCodes(null)}>
            I have saved them
          </Button>
        </Alert>
      )}

      {setup && (
        <form onSubmit={confirm} className="space-y-3 pb-1.5" noValidate>
          <p className="text-sm">
            In your authenticator app choose &ldquo;enter a setup key&rdquo; and type this key, or{" "}
            <a className="text-primary underline" href={setup.otpauth_uri}>
              open it in the app
            </a>{" "}
            on your phone.
          </p>
          <p className="break-all rounded bg-surface-2 p-2 font-mono text-sm">{setup.secret}</p>
          {code(
            "mfa-code",
            "6-digit code it shows",
            <Button type="submit" loading={busy}>
              Turn on
            </Button>,
          )}
        </form>
      )}

      {status.enabled && !codes && manage && (
        <div className="space-y-3 pb-1.5">
          <form
            onSubmit={withCode("/auth/mfa/recovery", (r) => {
              setStatus(r);
              setCodes(r.recovery_codes ?? null);
            })}
            noValidate
          >
            {code(
              "mfa-regen",
              "Current code, to get new recovery codes",
              <Button variant="secondary" type="submit" loading={busy}>
                New codes
              </Button>,
            )}
          </form>
          <form onSubmit={withCode("/auth/mfa/disable", (r) => setStatus(r))} noValidate>
            {code(
              "mfa-off",
              "Current or recovery code, to turn it off",
              <Button variant="danger" type="submit" loading={busy}>
                Turn off
              </Button>,
            )}
          </form>
        </div>
      )}
    </section>
  );
}
