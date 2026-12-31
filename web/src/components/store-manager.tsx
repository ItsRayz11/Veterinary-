"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { SessionSkeleton } from "@/components/session-skeleton";
import { ItemForm, type StockItem } from "@/components/store-item-form";
import { StoreImport } from "@/components/store-import";
import { Button, Field, Select, Skeleton, TextInput } from "@/components/ui/forms";
import { Alert, EmptyState } from "@/components/ui/primitives";
import { ClientApiError, apiFetch, apiSend } from "@/lib/client-api";
import { shortDate } from "@/lib/stores";
import { useUser } from "@/lib/use-user";

interface MyStore {
  id: number;
  name: string;
  kind: string;
  country: string;
  currency: string;
  city: string;
  address: string;
  phone: string;
  website: string;
  share_stock: boolean;
  status: "pending" | "approved" | "paused" | "removed";
}
interface Mine {
  store: MyStore | null;
  items?: number;
  low?: number;
  expiring?: number;
  visible?: number;
}
interface Items {
  results: StockItem[];
  has_more: boolean;
}
const message = (e: unknown) =>
  e instanceof ClientApiError ? e.message : "That did not work. Please try again.";

const STATUS = {
  pending: "Waiting for approval. You can fill in your stock now; visitors see it once approved.",
  approved: "",
  paused: "Paused by the VetSphere team, so visitors cannot see it. Your list still works.",
  removed: "Taken off the public list. Your own list still works.",
};

/** A store owner's own page: register once, then keep the stock list. */
export function StoreManager() {
  const user = useUser();
  const [mine, setMine] = useState<Mine | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [panel, setPanel] = useState<"store" | "add" | "import" | null>(null);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const signedIn = !!user;

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    apiFetch<Mine>("/my/store/")
      .then((d) => {
        if (!live) return;
        setMine(d ?? { store: null });
        setFailed(false);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [signedIn, version]);

  if (user === undefined) return <SessionSkeleton className="h-32 w-full" />;
  if (!user)
    return (
      <div className="space-y-3">
        <p className="max-w-2xl">
          Keep your stock list here for free: what is left, what is running short and what expires
          soon. If you share it, local vets can find your store by medicine.
        </p>
        <Alert tone="info">
          <Link href="/login?next=/my-store" className="underline">
            Sign in
          </Link>{" "}
          or{" "}
          <Link href="/register" className="underline">
            register
          </Link>{" "}
          to add your store.
        </Alert>
      </div>
    );
  if (failed)
    return (
      <Alert tone="danger">
        Could not load your store.{" "}
        <button type="button" className="underline" onClick={reload}>
          Try again
        </button>
      </Alert>
    );
  if (!mine) return <Skeleton className="h-32 w-full" />;

  const { store } = mine;
  if (!store)
    return (
      <div className="card p-4">
        <StoreForm onSaved={reload} />
      </div>
    );

  const close = () => setPanel(null);
  const saved = () => {
    close();
    reload();
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 className="text-lg font-medium">{store.name}</h2>
          <p className="text-sm text-muted">
            {store.city}, {store.country}.{" "}
            {store.share_stock
              ? `${mine.visible ?? 0} of ${mine.items ?? 0} items visible to visitors.`
              : "Your stock is private."}
          </p>
        </div>
        <Button variant="secondary" onClick={() => setPanel(panel === "store" ? null : "store")}>
          Store details
        </Button>
      </div>
      {STATUS[store.status] && <p className="text-sm text-warn">{STATUS[store.status]}</p>}
      {panel === "store" && (
        <div className="card p-4">
          <StoreForm
            store={store}
            onSaved={saved}
            onCancel={close}
            onDeleted={() => {
              close();
              setMine({ store: null });
            }}
          />
        </div>
      )}
      {panel === "add" && (
        <div className="card p-4">
          <ItemForm currency={store.currency} onSaved={saved} onCancel={close} />
        </div>
      )}
      {panel === "import" && (
        <div className="card p-4">
          <StoreImport onSaved={reload} onClose={close} />
        </div>
      )}
      {panel !== "add" && panel !== "import" && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setPanel("add")}>Add medicine</Button>
          <Button variant="secondary" onClick={() => setPanel("import")}>
            Paste a list
          </Button>
        </div>
      )}
      <StockList mine={mine} currency={store.currency} version={version} reload={reload} />
    </div>
  );
}

function StoreForm({
  store,
  onSaved,
  onCancel,
  onDeleted,
}: {
  store?: MyStore;
  onSaved: () => void;
  onCancel?: () => void;
  onDeleted?: () => void;
}) {
  const [countries, setCountries] = useState<{ iso2: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<ClientApiError | null>(null);
  useEffect(() => {
    if (store) return;
    apiFetch<{ iso2: string; name: string }[]>("/countries")
      .then((d) => setCountries(d ?? []))
      .catch(() => {});
  }, [store]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = {
      ...Object.fromEntries([...f].map(([k, v]) => [k, String(v).trim()])),
      share_stock: f.get("share_stock") === "on",
    };
    setBusy(true);
    setError(null);
    try {
      await apiSend(store ? "PATCH" : "POST", "/my/store/", body);
      onSaved();
    } catch (err) {
      setError(err instanceof ClientApiError ? err : new ClientApiError(message(err), 0));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await apiSend("DELETE", "/my/store/");
      onDeleted?.();
    } catch (err) {
      setError(err instanceof ClientApiError ? err : new ClientApiError(message(err), 0));
      setBusy(false);
    }
  }
  const text = (
    name: "name" | "city" | "address" | "phone" | "website",
    label: string,
    max: number,
    extra: { type?: string; required?: boolean; autoComplete?: string; hint?: string } = {},
  ) => (
    <Field id={`st-${name}`} label={label} error={error?.fields[name]} hint={extra.hint}>
      <TextInput
        id={`st-${name}`}
        name={name}
        maxLength={max}
        defaultValue={store?.[name] ?? ""}
        error={error?.fields[name]}
        {...extra}
      />
    </Field>
  );
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      {!store && <h2 className="text-lg font-medium sm:col-span-2">Add your store or clinic</h2>}
      {error && Object.keys(error.fields).length === 0 && (
        <div className="sm:col-span-2">
          <Alert tone="danger">{error.message}</Alert>
        </div>
      )}
      {text("name", "Name", 160, {
        required: true,
        autoComplete: "organization",
        hint:
          store?.status === "approved"
            ? "A new name, type or website is checked again before visitors see your store."
            : undefined,
      })}
      <Field id="st-kind" label="Type">
        <Select id="st-kind" name="kind" defaultValue={store?.kind ?? "offline"}>
          <option value="offline">Medical store</option>
          <option value="both">Store with online orders</option>
          <option value="online">Online shop only</option>
          <option value="clinic">Vet or clinic</option>
        </Select>
      </Field>
      {!store && (
        <Field id="st-country" label="Country" error={error?.fields.country}>
          <Select id="st-country" name="country" required defaultValue="">
            <option value="">Choose</option>
            {countries.map((c) => (
              <option key={c.iso2} value={c.iso2}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {text("city", "City", 100, { required: true, autoComplete: "address-level2" })}
      {text("address", "Address", 200, { autoComplete: "street-address" })}
      {text("phone", "Phone", 30, { type: "tel", autoComplete: "tel" })}
      {text("website", "Website", 200, { type: "url" })}
      <div className="space-y-1 text-sm sm:col-span-2">
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            name="share_stock"
            defaultChecked={store?.share_stock ?? false}
            className="size-4 shrink-0"
          />
          Show visitors which medicines I have and my prices
        </label>
        <p className="text-muted">
          Once approved, the details above are public. Quantities are never shown to visitors. You
          can stop sharing at any time.
        </p>
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" loading={busy}>
          {store ? "Save" : "Add my store"}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {store && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm sm:col-span-2">
          {closing ? (
            <>
              <p className="w-full">
                This deletes {store.name} and its whole stock list. It cannot be undone.
              </p>
              <Button type="button" variant="danger" loading={busy} onClick={remove}>
                Delete my store
              </Button>
              <Button type="button" variant="secondary" onClick={() => setClosing(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <button
              type="button"
              className="min-h-11 text-danger underline"
              onClick={() => setClosing(true)}
            >
              Delete my store
            </button>
          )}
        </div>
      )}
    </form>
  );
}

function StockList({
  mine,
  currency,
  version,
  reload,
}: {
  mine: Mine;
  currency: string;
  version: number;
  reload: () => void;
}) {
  const [view, setView] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Items | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () => {
        const p = new URLSearchParams({ view, q, page: String(page) });
        apiFetch<Items>(`/my/store/items/?${p}`)
          .then((d) => {
            if (!live) return;
            setData(d);
            setError(null);
          })
          .catch(() => live && setError("Could not load your list."));
      },
      q ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [view, q, page, version]);

  if (!mine.items && !data?.results.length)
    return (
      <EmptyState title="Your list is empty.">
        Add medicines one by one, or paste a list from a spreadsheet.
      </EmptyState>
    );
  return (
    <section aria-label="Stock" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {[
          ["", `All (${mine.items ?? 0})`],
          ["low", `Running short (${mine.low ?? 0})`],
          ["expiring", `Expiring in 90 days (${mine.expiring ?? 0})`],
        ].map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => {
              setView(v);
              setPage(1);
            }}
            className={`min-h-11 rounded-full border px-4 text-sm ${view === v ? "border-primary bg-primary/10 text-primary" : "border-border"}`}
          >
            {l}
          </button>
        ))}
        <div className="min-w-0 flex-1 basis-40">
          <TextInput
            id="stock-search"
            type="search"
            aria-label="Search my stock"
            placeholder="Search"
            value={q}
            maxLength={100}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {!data && !error && <Skeleton className="h-32 w-full" />}
      {data && !data.results.length && (
        <EmptyState title={q ? "No match." : "Nothing here. Good."} />
      )}
      {data && data.results.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.results.map((i) => (
            <ItemCard key={i.id} item={i} currency={currency} reload={reload} />
          ))}
        </ul>
      )}
      {(page > 1 || data?.has_more) && (
        <div className="flex gap-2">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button variant="secondary" disabled={!data?.has_more} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await apiSend("POST", "/my/store/confirm/");
              setConfirmed(true);
              reload();
            } catch (e) {
              setError(message(e));
            }
          }}
        >
          My whole list is correct today
        </Button>
        <p className="min-w-0 flex-1 basis-60 text-muted" role="status">
          {confirmed
            ? "Saved. Everything counts as checked today."
            : "Visitors stop seeing an item 14 days after its last change. This button renews all of them."}
        </p>
      </div>
    </section>
  );
}

function ItemCard({
  item: i,
  currency,
  reload,
}: {
  item: StockItem;
  currency: string;
  reload: () => void;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [n, setN] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const low = i.quantity <= i.low_at;
  const count = /^\d{1,6}$/.test(n) ? Number(n) : 0;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const move = (change: number) =>
    run(() => apiSend("POST", `/my/store/items/${i.id}/move/`, { change }));

  if (mode === "edit")
    return (
      <li className="card p-4 md:col-span-2">
        <ItemForm
          item={i}
          currency={currency}
          onCancel={() => setMode("view")}
          onSaved={() => {
            setMode("view");
            reload();
          }}
        />
      </li>
    );
  return (
    <li className="card flex min-w-0 flex-col gap-2 p-4 text-sm [overflow-wrap:anywhere]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-medium">{i.brand}</h3>
          <p className="text-muted">
            {[i.pack, i.contains, i.maker].filter(Boolean).join(" · ") || "No pack given"}
          </p>
        </div>
        <p className={`shrink-0 text-right ${low ? "text-warn" : ""}`}>
          <span className="block text-xl font-medium tabular-nums">{i.quantity}</span>
          {i.quantity === 0 ? "Out" : low ? "Running short" : "left"}
        </p>
      </div>
      <p>
        {i.price ? `${i.currency} ${i.price}` : "No price"}
        {i.expires_on && ` · Expires ${shortDate(i.expires_on)}`}
        {!i.shared && " · Hidden from visitors"}
      </p>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {mode === "delete" ? (
          <>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => run(() => apiSend("DELETE", `/my/store/items/${i.id}/`))}
            >
              Delete {i.brand}
            </Button>
            <Button variant="secondary" onClick={() => setMode("view")}>
              Keep
            </Button>
          </>
        ) : (
          <>
            <div className="w-20">
              <TextInput
                id={`n-${i.id}`}
                aria-label={`How many of ${i.brand}`}
                inputMode="numeric"
                value={n}
                maxLength={6}
                onChange={(e) => setN(e.target.value)}
              />
            </div>
            <Button variant="secondary" disabled={busy || !count} onClick={() => move(-count)}>
              Sold
            </Button>
            <Button variant="secondary" disabled={busy || !count} onClick={() => move(count)}>
              Received
            </Button>
            <Button variant="secondary" onClick={() => setMode("edit")}>
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setMode("delete")}>
              Delete
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
