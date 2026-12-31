"use client";

import { useEffect, useState } from "react";
import { Button, Field, TextInput } from "@/components/ui/forms";
import { apiFetch, apiSend } from "@/lib/client-api";
import { CrudSection, type FieldDef } from "./crud-section";
import { words } from "./labels";
import { ROWS, ROW_BUTTON, SubHead } from "./parts";
import { ListShell, errText, fmt, useList } from "./tabs";

interface Retailer extends Record<string, unknown> {
  id: number;
  name: string;
  country_iso2: string;
  kind: string;
  status: string;
  city: string;
  address: string;
  phone: string;
  owner: string;
  share_stock: boolean;
  items: number;
}
interface Offer extends Record<string, unknown> {
  id: number;
  retailer_name: string;
  pack_label: string;
  amount: string;
  currency: string;
  stock_state: string;
  effective_stock: string;
  stock_checked_at: string | null;
  status: string;
  verified: boolean;
}
interface Fx extends Record<string, unknown> {
  id: number;
  currency: string;
  usd_per_unit: string;
  as_of: string;
  source_note: string;
}

const STATUS = [
  ["pending", "Pending review"],
  ["approved", "Approved"],
  ["paused", "Paused"],
  ["removed", "Removed"],
] as const;

const KINDS = [
  ["online", "Online shop"],
  ["offline", "Physical store"],
  ["both", "Online and physical"],
  ["clinic", "Vet or clinic"],
] as const;

function PackFinder() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<{ id: number; label: string }[]>([]);
  return (
    <details className="card text-sm">
      <summary className="fold flex min-h-11 cursor-pointer items-center px-3 font-medium">
        Find a product pack ID
      </summary>
      <div className="space-y-1 border-t border-border p-3">
        <Field id="pack-find" label="Brand name" hint="Type 2 letters or more">
          <TextInput
            id="pack-find"
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              if (e.target.value.trim().length >= 2)
                apiFetch<{ results: { id: number; label: string }[] }>(
                  `/staff/lookups/packs/?q=${encodeURIComponent(e.target.value.trim())}`,
                ).then((r) => setHits(r?.results ?? []));
              else setHits([]);
            }}
          />
        </Field>
        {hits.length > 0 && (
          <ul className="text-xs">
            {hits.map((h) => (
              <li key={h.id}>
                <span className="font-mono">{h.id}</span> {h.label}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

interface Brand {
  id: string;
  brand_key: string;
  country: string;
  stores: number;
  brand: string;
  contains: string;
  maker: string;
  pack: string;
}

/** Brands stores sell that no catalogue record matches yet. Matching one updates every store. */
function StoreBrands() {
  const list = useList<Brand>("/staff/store-brands/");
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  return (
    <section className="space-y-2" aria-label="Local brands">
      <SubHead
        title="Local brands to match"
        help="Names from store lists that fit no product record. Match one and it shows on that product's page for every store that sells it."
      />
      {note && <p role="status">{note}</p>}
      <ListShell list={list} empty="Nothing to match.">
        {(rows) => (
          <ul className={ROWS}>
            {rows.map((b) => (
              <li key={b.id} className="px-3 py-2 [overflow-wrap:anywhere]">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0">
                    <span className="text-[0.9375rem] font-medium">{b.brand}</span>
                    <span className="block text-[0.8125rem] leading-[1.125rem] text-muted">
                      {[
                        b.contains,
                        b.maker,
                        b.pack,
                        b.country,
                        `${b.stores} ${b.stores === 1 ? "store" : "stores"}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </p>
                  <button
                    type="button"
                    className={ROW_BUTTON}
                    aria-expanded={open === b.id}
                    aria-label={`${open === b.id ? "Close" : "Match"} ${b.brand}`}
                    onClick={() => setOpen(open === b.id ? null : b.id)}
                  >
                    {open === b.id ? "Close" : "Match"}
                  </button>
                </div>
                {open === b.id && (
                  <BrandMatch
                    brand={b}
                    onDone={(name) => {
                      setOpen(null);
                      setNote(`${b.brand} is matched to ${name}.`);
                      list.reload();
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </ListShell>
    </section>
  );
}

function BrandMatch({ brand, onDone }: { brand: Brand; onDone: (name: string) => void }) {
  const [q, setQ] = useState(brand.brand);
  const [hits, setHits] = useState<{ slug: string; name: string; manufacturer: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      apiFetch<{ results: typeof hits }>(
        `/my/store/suggest/?country=${brand.country}&q=${encodeURIComponent(q)}`,
      )
        .then((d) => live && setHits(d?.results ?? []))
        .catch(() => live && setError("Could not search."));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, brand.country]);
  const id = `match-${brand.id}`;
  return (
    <div className="space-y-2">
      <Field id={id} label="Product record">
        <TextInput id={id} value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />
      </Field>
      {error && <p className="text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {hits.map((h) => (
          <Button
            key={h.slug}
            variant="secondary"
            onClick={async () => {
              try {
                await apiSend("POST", "/staff/store-brands/match/", {
                  brand_key: brand.brand_key,
                  country: brand.country,
                  product: h.slug,
                });
                onDone(h.name);
              } catch (e) {
                setError(errText(e));
              }
            }}
          >
            {h.name}, {h.manufacturer}
          </Button>
        ))}
        {hits.length === 0 && <p className="text-muted">No product record with this name.</p>}
      </div>
    </div>
  );
}

export function MarketTab({ admin }: { admin: boolean }) {
  const retailers = useList<Retailer>("/staff/retailers/");
  const countries = useList<{ id: number; iso2: string; name: string }>(
    "/staff/lookups/countries/",
  );
  const retailerOptions = (retailers.rows ?? []).map(
    (r) => [String(r.id), r.name] as [string, string],
  );
  const countryOptions = (countries.rows ?? []).map(
    (c) => [String(c.id), `${c.name} (${c.iso2})`] as [string, string],
  );
  const retailerFields: FieldDef[] = [
    { name: "name", label: "Retailer name" },
    { name: "country", label: "Country", type: "select" },
    { name: "city", label: "City" },
    {
      name: "kind",
      label: "Type",
      type: "select",
      options: KINDS,
    },
    { name: "address", label: "Address" },
    { name: "phone", label: "Phone" },
    { name: "website", label: "Website", type: "url" },
    { name: "status", label: "Status", type: "select", options: STATUS },
    { name: "integrates_stock", label: "Retailer syncs stock itself", type: "checkbox" },
  ];
  return (
    <div className="space-y-5">
      <section className="space-y-2" aria-label="Retailers">
        <CrudSection<Retailer>
          path="/staff/retailers"
          title="Stores and clinics"
          caption="Retailers"
          empty="No stores yet. Owners add theirs on the My store page."
          newLabel="Add a store"
          dynamicOptions={{ country: countryOptions }}
          defaults={{ kind: "online", status: "pending" }}
          fields={retailerFields}
          columns={[
            {
              header: "Store",
              render: (r) => (
                <>
                  {r.name}
                  <p className="text-xs text-muted">
                    {[r.address, r.phone, r.owner && `account ${r.owner}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </>
              ),
            },
            { header: "Where", render: (r) => [r.city, r.country_iso2].filter(Boolean).join(", ") },
            { header: "Type", render: (r) => KINDS.find(([k]) => k === r.kind)?.[1] ?? r.kind },
            {
              header: "Stock list",
              render: (r) => `${r.items} items, ${r.share_stock ? "shared" : "private"}`,
            },
            { header: "Status", render: (r) => words(r.status) },
          ]}
          actions={[
            {
              label: "Approve",
              main: true,
              show: (r) => r.status === "pending",
              run: (r) => apiSend("PATCH", `/staff/retailers/${r.id}/`, { status: "approved" }),
            },
          ]}
        />
      </section>

      <StoreBrands />

      <section className="space-y-2" aria-label="Offers">
        <CrudSection<Offer>
          path="/staff/offers"
          title="Offers and stock"
          help="Only approved and verified offers from approved retailers are public. Stock is shown only if checked within 14 days; otherwise it reads Unknown."
          notice="Never set a stock state you have not confirmed with the retailer."
          caption="Retailer offers"
          empty="No offers yet."
          newLabel="Add an offer"
          dynamicOptions={{ retailer: retailerOptions }}
          defaults={{ stock_state: "unknown", status: "pending", currency: "" }}
          fields={[
            { name: "retailer", label: "Retailer", type: "select" },
            {
              name: "pack",
              label: "Product pack ID",
              type: "number",
              hint: "See “Find a product pack ID” on this page",
            },
            { name: "amount", label: "Price", type: "number" },
            { name: "currency", label: "Currency (ISO 4217)" },
            { name: "price_observed_on", label: "Price date (YYYY-MM-DD)" },
            {
              name: "stock_state",
              label: "Stock",
              type: "select",
              options: [
                ["unknown", "Unknown"],
                ["in_stock", "In stock"],
                ["limited", "Limited"],
                ["out_of_stock", "Out of stock"],
              ],
              hint: "Only what the retailer has confirmed",
            },
            { name: "stock_checked_at", label: "Stock last checked (ISO date-time)" },
            { name: "listing_url", label: "Listing link (https)", type: "url" },
            { name: "tax_shipping_note", label: "Tax / shipping note" },
            { name: "status", label: "Status", type: "select", options: STATUS },
            { name: "verified", label: "Verified against the listing", type: "checkbox" },
          ]}
          columns={[
            {
              header: "Offer",
              render: (r) => (
                <>
                  {r.retailer_name}
                  <p className="text-xs text-muted">{r.pack_label}</p>
                </>
              ),
            },
            { header: "Price", render: (r) => `${r.currency} ${r.amount}` },
            {
              header: "Stock",
              render: (r) => (
                <>
                  {words(r.effective_stock)}
                  {r.stock_checked_at && (
                    <p className="text-xs text-muted">checked {fmt(r.stock_checked_at)}</p>
                  )}
                </>
              ),
            },
            {
              header: "State",
              render: (r) => `${words(r.status)}${r.verified ? ", verified" : ""}`,
            },
          ]}
        />
        <PackFinder />
      </section>

      {admin && (
        <section className="space-y-2" aria-label="Exchange rates">
          <CrudSection<Fx>
            path="/staff/fx-rates"
            title="Exchange rates"
            help="Indicative only. Entered by an admin from a source you note here. VetSphere never fetches or invents rates; without a rate, no conversion is shown."
            caption="Exchange rates"
            empty="No rates entered. Prices show in local currency only."
            newLabel="Add a rate"
            fields={[
              { name: "currency", label: "Currency (ISO 4217)" },
              { name: "usd_per_unit", label: "USD per 1 unit of this currency", type: "number" },
              { name: "as_of", label: "As of (ISO date-time)" },
              { name: "source_note", label: "Source of the rate" },
            ]}
            columns={[
              { header: "Currency", render: (r) => r.currency },
              { header: "USD per unit", render: (r) => r.usd_per_unit, unit: " USD per unit" },
              { header: "As of", render: (r) => fmt(r.as_of) },
              { header: "Source", render: (r) => r.source_note },
            ]}
          />
        </section>
      )}
    </div>
  );
}
