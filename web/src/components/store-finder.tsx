"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button, Field, Select, Skeleton, TextInput } from "@/components/ui/forms";
import { Alert, DataTable, EmptyState, td } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/client-api";
import { shortDate, type Available, type Store } from "@/lib/stores";

interface Directory {
  results: Store[];
  has_more: boolean;
  cities: { country: string; city: string; stores: number }[];
}

function Contact({ store }: { store: Store }) {
  return (
    <span className="flex flex-wrap gap-x-4">
      {store.phone && (
        <a href={`tel:${store.phone.replace(/[^\d+]/g, "")}`} className="py-2 underline">
          {store.phone}
        </a>
      )}
      {store.website && (
        <a
          href={store.website}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          className="py-2 underline"
        >
          Website
        </a>
      )}
    </span>
  );
}

/** Which store has it and at what price. Used on the finder and on product pages. */
export function AvailableTable({
  rows,
  hideBrand = false,
}: {
  rows: Available[];
  hideBrand?: boolean;
}) {
  return (
    <DataTable
      caption="Stores with this medicine"
      columns={hideBrand ? ["Store", "Pack", "Price"] : ["Medicine", "Store", "Price"]}
      rows={rows.length}
    >
      <tbody>
        {rows.map((r) => {
          const where = [r.store.address, r.store.city, r.store.country].filter(Boolean).join(", ");
          const store = (
            <>
              <span className="font-medium">{r.store.name}</span>
              <span className="block text-muted">{where}</span>
              <Contact store={r.store} />
            </>
          );
          return (
            <tr key={r.id} className="[overflow-wrap:anywhere]">
              <th scope="row" className={`${td} font-normal`}>
                {hideBrand ? (
                  store
                ) : (
                  <>
                    {r.product ? (
                      <Link href={`/products/${r.product}`} className="font-medium underline">
                        {r.brand}
                      </Link>
                    ) : (
                      <span className="font-medium">{r.brand}</span>
                    )}
                    <span className="block text-muted">
                      {[r.pack, r.contains, r.maker].filter(Boolean).join(" · ")}
                    </span>
                  </>
                )}
              </th>
              <td className={td}>{hideBrand ? r.pack || "Not stated" : store}</td>
              <td className={td}>
                {r.price ? `${r.currency} ${r.price}` : "Ask the store"}
                <span className="block text-muted">
                  {r.price && r.price_on && `Price of ${shortDate(r.price_on)}. `}
                  In stock on {shortDate(r.counted_on)}
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </DataTable>
  );
}

/** Search stock by medicine, or browse stores and clinics by city. The address keeps the search. */
export function StoreFinder() {
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [ready, setReady] = useState(false);
  const [found, setFound] = useState<{ for: string; rows: Available[] } | null>(null);
  const [dir, setDir] = useState<Directory | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const query = q.trim();
  const searching = query.length >= 2;

  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams(window.location.search);
      setQ(p.get("q") ?? "");
      setCountry(p.get("country") ?? "");
      setCity(p.get("city") ?? "");
      setReady(true);
    });
    return () => clearTimeout(t);
  }, []);

  const place = useMemo(() => {
    const p = new URLSearchParams();
    if (country) p.set("country", country);
    if (city) p.set("city", city);
    return p.toString();
  }, [country, city]);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    const t = setTimeout(() => {
      const shown = new URLSearchParams(place);
      if (searching) shown.set("q", query);
      window.history.replaceState(null, "", shown.size ? `?${shown}` : window.location.pathname);
      const list = new URLSearchParams(place);
      if (kind) list.set("kind", kind);
      list.set("page", String(page));
      Promise.all([
        apiFetch<Directory>(`/stores/?${list}`),
        searching
          ? apiFetch<{ results: Available[] }>(`/stores/availability/?${shown}`)
          : Promise.resolve(null),
      ])
        .then(([d, a]) => {
          if (!live) return;
          setDir(d);
          setFound(a && { for: query, rows: a.results });
          setFailed(false);
        })
        .catch(() => live && setFailed(true));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [ready, query, searching, place, kind, page, tries]);

  const cities = dir?.cities ?? [];
  const countries = [...new Set(cities.map((c) => c.country))].sort();
  const inCountry = cities.filter((c) => !country || c.country === country);
  const filtered = !!(country || city || kind);

  return (
    <div className="space-y-4">
      <div className="pair-grid sm:grid-cols-[2fr_1fr_1fr]">
        <div className="max-sm:col-span-full">
          <Field id="sf-q" label="Medicine">
            <TextInput
              id="sf-q"
              type="search"
              value={q}
              maxLength={100}
              placeholder="Brand or active ingredient"
              onChange={(e) => setQ(e.target.value)}
            />
          </Field>
        </div>
        <Field id="sf-country" label="Country">
          <Select
            id="sf-country"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              setCity("");
              setPage(1);
            }}
          >
            <option value="">All</option>
            {[...new Set([...countries, ...(country ? [country] : [])])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field id="sf-city" label="City">
          <Select
            id="sf-city"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            {city && !inCountry.some((c) => c.city === city) && <option>{city}</option>}
            {inCountry.map((c) => (
              <option key={`${c.country}-${c.city}`} value={c.city}>
                {c.city} ({c.stores})
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {failed && (
        <Alert tone="danger">
          Could not load the stores.{" "}
          <button type="button" className="underline" onClick={() => setTries((n) => n + 1)}>
            Try again
          </button>
        </Alert>
      )}
      {!dir && !failed && <Skeleton className="h-32 w-full" />}

      <div aria-live="polite">
        {searching && found && !failed && (
          <section aria-label="Stores with this medicine" className="space-y-2">
            {found.rows.length ? (
              <AvailableTable rows={found.rows} />
            ) : (
              <EmptyState title={`No store has listed “${found.for}” yet.`}>
                {!dir?.results.length
                  ? "Stores add their own stock, so this list grows as they join."
                  : city
                    ? "Try all cities, or call a store below."
                    : "A store below may still have it. Call to ask."}
              </EmptyState>
            )}
          </section>
        )}
      </div>

      {dir && (
        <section aria-labelledby="sf-list" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="sf-list" className="mr-auto text-lg font-medium">
              Stores and clinics
            </h2>
            {[
              ["", "All"],
              ["store", "Stores"],
              ["clinic", "Vets and clinics"],
            ].map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={kind === v}
                onClick={() => {
                  setKind(v);
                  setPage(1);
                }}
                className={`min-h-11 rounded-full border px-4 text-sm ${kind === v ? "border-primary bg-primary/10 text-primary" : "border-border"}`}
              >
                {l}
              </button>
            ))}
          </div>
          {dir.results.length === 0 ? (
            <EmptyState title={filtered ? "None here yet." : "No stores have joined yet."}>
              Do you run a store or clinic?{" "}
              <Link href="/my-store" className="underline">
                Add it for free
              </Link>
            </EmptyState>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {dir.results.map((s) => (
                <li key={s.id} className="card min-w-0 p-4 text-sm [overflow-wrap:anywhere]">
                  <h3 className="text-base font-medium">{s.name}</h3>
                  <p className="text-muted">{s.kind_label}</p>
                  <p>{[s.address, s.city, s.country].filter(Boolean).join(", ")}</p>
                  <Contact store={s} />
                </li>
              ))}
            </ul>
          )}
          {(page > 1 || dir.has_more) && (
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={!dir.has_more}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
