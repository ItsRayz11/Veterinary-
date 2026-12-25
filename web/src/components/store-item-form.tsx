"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Field, TextInput } from "@/components/ui/forms";
import { Alert } from "@/components/ui/primitives";
import { ClientApiError, apiFetch, apiSend } from "@/lib/client-api";

export interface StockItem {
  id: number;
  product: string | null;
  brand: string;
  contains: string;
  maker: string;
  pack: string;
  quantity: number;
  low_at: number;
  price: string | null;
  currency: string;
  price_on: string | null;
  expires_on: string | null;
  shared: boolean;
  counted_at: string;
}
interface Suggestion {
  slug: string;
  name: string;
  generic: string;
  manufacturer: string;
}

/** Add or edit one line. Choosing a listed product fills the names; any other brand is welcome. */
export function ItemForm({
  item,
  currency,
  onSaved,
  onCancel,
}: {
  item?: StockItem;
  currency: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState({
    brand: item?.brand ?? "",
    contains: item?.contains ?? "",
    maker: item?.maker ?? "",
    pack: item?.pack ?? "",
    quantity: String(item?.quantity ?? ""),
    low_at: String(item?.low_at ?? ""),
    price: item?.price ?? "",
    expires_on: item?.expires_on ?? "",
  });
  const [shared, setShared] = useState(item?.shared ?? true);
  const [picked, setPicked] = useState<Suggestion | null>(null);
  const [hits, setHits] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ClientApiError | null>(null);
  const typed = form.brand.trim();
  const looking = typed.length >= 2 && typed !== item?.brand && typed !== picked?.name;

  useEffect(() => {
    if (!looking) return;
    let live = true;
    const t = setTimeout(() => {
      apiFetch<{ results: Suggestion[] }>(`/my/store/suggest/?q=${encodeURIComponent(typed)}`)
        .then((d) => live && setHits(d?.results ?? []))
        .catch(() => {});
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [typed, looking]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = {
      ...form,
      quantity: Number(form.quantity || 0),
      low_at: Number(form.low_at || 0),
      price: form.price || null,
      expires_on: form.expires_on || null,
      shared,
    };
    if (picked && picked.name === typed) body.product = picked.slug;
    try {
      await apiSend(
        item ? "PATCH" : "POST",
        item ? `/my/store/items/${item.id}/` : "/my/store/items/",
        body,
      );
      onSaved();
    } catch (err) {
      setError(
        err instanceof ClientApiError ? err : new ClientApiError("Could not save. Try again.", 0),
      );
      setBusy(false);
    }
  }

  const id = (k: string) => `it-${item?.id ?? "new"}-${k}`;
  const input = (
    name: keyof typeof form,
    label: string,
    props: { type?: string; maxLength?: number; placeholder?: string; min?: number; step?: string },
  ) => (
    <Field id={id(name)} label={label} error={error?.fields[name]}>
      <TextInput
        id={id(name)}
        value={form[name]}
        autoComplete="off"
        error={error?.fields[name]}
        onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
        {...props}
      />
    </Field>
  );
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {error && Object.keys(error.fields).length === 0 && (
        <div className="col-span-full">
          <Alert tone="danger">{error.message}</Alert>
        </div>
      )}
      <div className="space-y-2 sm:col-span-2">
        {input("brand", "Medicine name", { maxLength: 200, placeholder: "As printed on the pack" })}
        {looking && hits.length > 0 && (
          <ul aria-label="Listed products" className="flex flex-wrap gap-2">
            {hits.map((h) => (
              <li key={h.slug} className="min-w-0">
                <button
                  type="button"
                  className="min-h-11 max-w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 py-1 text-left text-sm hover:border-primary"
                  onClick={() => {
                    setPicked(h);
                    setForm((f) => ({
                      ...f,
                      brand: h.name,
                      contains: h.generic.slice(0, 200),
                      maker: h.manufacturer.slice(0, 160),
                    }));
                  }}
                >
                  {h.name} <span className="text-muted">{h.manufacturer}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {input("contains", "Active ingredient", { maxLength: 200 })}
      {input("maker", "Company", { maxLength: 160 })}
      {input("pack", "Pack", { maxLength: 80, placeholder: "100 mL bottle" })}
      {input("quantity", "Quantity now", { type: "number", min: 0, step: "1" })}
      {input("low_at", "Warn me at", { type: "number", min: 0, step: "1" })}
      {input("price", `Price (${currency})`, { type: "number", min: 0, step: "0.01" })}
      {input("expires_on", "Earliest expiry", { type: "date" })}
      <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2 lg:col-span-3 lg:self-end">
        <input
          type="checkbox"
          checked={shared}
          onChange={(e) => setShared(e.target.checked)}
          className="size-4 shrink-0"
        />
        Visitors may see this item, if my store shares its stock
      </label>
      <div className="col-span-full flex gap-2">
        <Button type="submit" loading={busy} disabled={!typed}>
          Save
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
