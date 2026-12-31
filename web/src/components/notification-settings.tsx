"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/forms";
import { HelpTip } from "@/components/ui/help-tip";
import { apiFetch, apiSend } from "@/lib/client-api";
import { keyToBytes, pushSupported } from "@/lib/push";

type State = "loading" | "unsupported" | "off-server" | "blocked" | "off" | "on";

/**
 * Opt this device in or out of web push: one row, meant to sit inside a card. Settings uses the
 * default wording; My records and the review panel pass their own.
 */
export function NotificationSettings({
  title = "Notifications",
  description = "When a job or scholarship you posted is approved or declined.",
  help = "Nothing else is sent, and you can turn it off at any time. It applies to this device only.",
  onChange,
  showUnavailable = false,
}: {
  title?: string;
  /** One short line; the rest belongs in `help`. */
  description?: string;
  help?: ReactNode;
  /** Called after this device is turned on or off. */
  onChange?: () => void;
  /** Explain an unsupported browser or a server without push instead of rendering nothing. */
  showUnavailable?: boolean;
} = {}) {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!pushSupported()) return live && setState("unsupported");
      const cfg = await apiFetch<{ enabled: boolean }>("/push/config");
      if (!cfg?.enabled) return live && setState("off-server");
      if (Notification.permission === "denied") return live && setState("blocked");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (live) setState(sub ? "on" : "off");
    })().catch(() => live && setState("unsupported"));
    return () => {
      live = false;
    };
  }, []);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      const cfg = await apiFetch<{ public_key: string }>("/push/config");
      if (!cfg?.public_key) throw new Error("not enabled");
      if ((await Notification.requestPermission()) !== "granted") {
        setState("blocked");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyToBytes(cfg.public_key),
      });
      await apiSend("POST", "/push/subscribe", sub.toJSON());
      setState("on");
      onChange?.();
    } catch {
      setError("Could not turn notifications on. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await apiSend("POST", "/push/unsubscribe", { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setState("off");
      onChange?.();
    } catch {
      setError("Could not turn notifications off. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "loading") return null;
  const unavailable = state === "unsupported" || state === "off-server";
  if (unavailable && !showUnavailable) return null;
  const line = {
    unsupported:
      "This browser cannot receive notifications. On iPhone and iPad, add the site to the Home Screen first, then open it from there.",
    "off-server": "Notifications are not switched on for the site yet.",
    blocked: "Blocked for this site. Allow notifications in your browser settings to turn this on.",
    off: description,
    on: `On. ${description}`,
  }[state];

  return (
    <section aria-label={title} className="flex items-center gap-3 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <h2 className="text-[0.9375rem] font-medium leading-5">
          {title} <HelpTip label={`About ${title}`}>{help}</HelpTip>
        </h2>
        <p className="text-[0.8125rem] leading-[1.125rem] text-muted">{line}</p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
      {(state === "off" || state === "on") && (
        <Button
          variant="secondary"
          className="shrink-0"
          onClick={state === "off" ? enable : disable}
          disabled={busy}
        >
          {state === "off" ? "Turn on" : "Turn off"}
          <span className="sr-only"> notifications</span>
        </Button>
      )}
    </section>
  );
}
