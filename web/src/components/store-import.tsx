"use client";

import { useState } from "react";
import { Button } from "@/components/ui/forms";
import { Alert } from "@/components/ui/primitives";
import { ClientApiError, apiSend } from "@/lib/client-api";
import { parseStock } from "@/lib/stock-paste";

const BATCH = 500; // rows the API takes in one request

/** Paste rows copied from a spreadsheet. The preview line says what will be saved. */
export function StoreImport({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const parsed = text.trim() ? parseStock(text) : null;

  async function save() {
    if (!parsed?.rows.length) return;
    setBusy(true);
    setError(null);
    let added = 0;
    let updated = 0;
    let sent = 0;
    try {
      for (; sent < parsed.rows.length; sent += BATCH) {
        const r = await apiSend<{ added: number; updated: number }>(
          "POST",
          "/my/store/items/import/",
          { rows: parsed.rows.slice(sent, sent + BATCH) },
        );
        added += r.added;
        updated += r.updated;
      }
      setDone(`Saved: ${added} added, ${updated} updated.`);
      setText("");
    } catch (e) {
      const why = e instanceof ClientApiError ? e.message : "Could not save. Try again.";
      setError(sent ? `The first ${sent} rows were saved. In the next ${BATCH}: ${why}` : why);
    } finally {
      setBusy(false);
      onSaved();
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <label htmlFor="stock-paste" className="block font-medium">
        Paste rows from your spreadsheet
      </label>
      <p id="stock-paste-hint" className="text-muted">
        First line: headings. Use Name, and any of Ingredient, Company, Pack, Quantity, Low, Price,
        Expiry. A medicine with the same name and pack is updated.
      </p>
      <textarea
        id="stock-paste"
        aria-describedby="stock-paste-hint"
        value={text}
        rows={8}
        onChange={(e) => {
          setText(e.target.value);
          setDone(null);
        }}
        placeholder={"Name, Pack, Quantity, Low, Price, Expiry"}
        className="neo-inset w-full rounded-[var(--radius-md)] border border-border px-3 py-2 font-mono text-sm focus:border-primary"
      />
      {parsed?.error && <p className="text-warn">{parsed.error}</p>}
      {parsed && !parsed.error && (
        <p role="status">
          {parsed.rows.length} {parsed.rows.length === 1 ? "medicine" : "medicines"} ready to save.
          {parsed.ignored.length > 0 && (
            <span className="block text-warn">
              Not saved, heading not recognised: {parsed.ignored.join(", ")}.
            </span>
          )}
        </p>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      {done && <Alert tone="ok">{done}</Alert>}
      <div className="flex gap-2">
        <Button loading={busy} disabled={!parsed?.rows.length} onClick={save}>
          Save list
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}
