"use client";

import { useState, type FormEvent } from "react";
import { Button, Field, TextInput } from "@/components/ui/forms";
import { Alert } from "@/components/ui/primitives";
import { apiSend } from "@/lib/client-api";
import { readGlb } from "@/lib/glb-upload";
import { CrudSection } from "./crud-section";
import { errText, fmt } from "./tabs";

interface Supplier extends Record<string, unknown> {
  id: number;
  name: string;
  owner: string;
  status: string;
}
interface Catalog extends Record<string, unknown> {
  id: number;
  title: string;
  supplier_name: string;
  status: string;
  asset_size: number;
  rights_confirmed: boolean;
  reject_reason: string;
  scan_status: string;
  scan_detail: string;
  price_amount: string | null;
  price_currency: string;
}
interface Plan extends Record<string, unknown> {
  id: number;
  name: string;
  kind: string;
  amount: string;
  currency: string;
  active: boolean;
}
interface Lead extends Record<string, unknown> {
  id: number;
  name: string;
  email: string;
  company: string;
  plan: string;
  catalog: string;
  message: string;
  status: string;
  created_at: string;
}

const STATUS = [
  ["pending", "Pending review"],
  ["approved", "Approved"],
  ["paused", "Paused"],
  ["removed", "Removed"],
] as const;

/** A model the team adds itself. It waits below for approval like any other. */
function GuideUpload({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open)
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Add a guide model
      </Button>
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const model = await readGlb(f.get("file"));
      if ("error" in model) return setError(model.error);
      await apiSend("POST", "/staff/guide-models/", {
        title: f.get("title"),
        description: f.get("description"),
        credit: f.get("credit"),
        credit_url: f.get("credit_url"),
        rights_confirmed: f.get("rights") === "on",
        asset_base64: model.data,
      });
      setOpen(false);
      onSaved();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="card space-y-3 p-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <Field id="g-title" label="Title">
        <TextInput id="g-title" name="title" required maxLength={160} />
      </Field>
      <Field id="g-desc" label="What it shows">
        <TextInput id="g-desc" name="description" maxLength={2000} />
      </Field>
      <Field
        id="g-credit"
        label="Credit"
        hint="Author and licence, shown under the model. Leave empty if you made it."
      >
        <TextInput id="g-credit" name="credit" maxLength={200} />
      </Field>
      <Field id="g-url" label="Credit link">
        <TextInput id="g-url" name="credit_url" type="url" maxLength={500} />
      </Field>
      <Field id="g-file" label="Model (.glb, up to 3 MB)">
        <TextInput id="g-file" name="file" type="file" accept=".glb" required className="py-2" />
      </Field>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" name="rights" required className="size-4 shrink-0" />I made this
        model, or its licence allows using it here
      </label>
      <div className="flex gap-2">
        <Button type="submit" loading={busy}>
          Upload
        </Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function CatalogsTab({ admin }: { admin: boolean }) {
  const [uploads, setUploads] = useState(0);
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <section className="min-w-0 space-y-2" aria-label="Suppliers">
        <h3 className="font-semibold">Suppliers</h3>
        <CrudSection<Supplier>
          path="/staff/suppliers"
          caption="Suppliers"
          empty="No suppliers yet. A company applies from the public 3D catalogs page."
          canCreate={false}
          fields={[
            { name: "name", label: "Name" },
            { name: "description", label: "About", type: "textarea" },
            { name: "website", label: "Website", type: "url" },
            { name: "status", label: "Status", type: "select", options: STATUS },
          ]}
          columns={[
            { header: "Supplier", render: (r) => r.name },
            { header: "Account", render: (r) => r.owner },
            { header: "Status", render: (r) => r.status },
          ]}
        />
      </section>

      <section className="min-w-0 space-y-2" aria-label="3D models">
        <h3 className="font-semibold">3D models</h3>
        <p className="text-sm text-muted">
          Uploads are scanned on arrival (structure, external links, scripts, compressed-mesh
          extensions, plus ClamAV or VirusTotal when configured) and blocked if unsafe. Approval
          needs a clean scan and the supplier&rsquo;s rights confirmation; still look at each model.
        </p>
        <GuideUpload onSaved={() => setUploads((n) => n + 1)} />
        <CrudSection<Catalog>
          key={uploads}
          path="/staff/catalogs-3d"
          caption="3D models"
          empty="No models yet. Add a guide model above."
          canCreate={false}
          fields={[
            { name: "title", label: "Title" },
            { name: "description", label: "Description", type: "textarea" },
            { name: "collection", label: "Collection" },
            { name: "fallback_image_path", label: "Fallback image path (e.g. /images/x.png)" },
            { name: "credit", label: "Credit (author and licence)" },
            { name: "credit_url", label: "Credit link", type: "url" },
            { name: "rights_confirmed", label: "Rights confirmed", type: "checkbox" },
            { name: "price_amount", label: "Reference price", type: "number" },
            { name: "price_currency", label: "Price currency (ISO 4217)" },
            { name: "status", label: "Status", type: "select", options: STATUS },
            { name: "reject_reason", label: "Reason if rejected" },
          ]}
          columns={[
            {
              header: "Model",
              render: (r) => (
                <>
                  {r.title}
                  <p className="text-xs text-muted">
                    {r.supplier_name} · {Math.round(r.asset_size / 1024)} KB
                  </p>
                </>
              ),
            },
            {
              header: "Status",
              render: (r) => (
                <>
                  {r.status}
                  {r.rights_confirmed ? "" : " (rights not confirmed)"}
                  {r.price_amount && (
                    <p className="text-xs text-muted">
                      {r.price_currency} {r.price_amount}
                    </p>
                  )}
                </>
              ),
            },
            {
              header: "Safety scan",
              render: (r) => (
                <>
                  <span className={r.scan_status === "clean" ? "" : "text-warn"}>
                    {r.scan_status}
                  </span>
                  {r.scan_detail && <p className="text-xs text-muted">{r.scan_detail}</p>}
                </>
              ),
            },
          ]}
          actions={[
            {
              label: "Rescan",
              show: (r) => r.asset_size > 0,
              run: async (r) => {
                const out = await apiSend<{ scan_status: string; scan_detail: string }>(
                  "POST",
                  `/staff/catalogs-3d/${r.id}/rescan/`,
                  {},
                );
                return `Scan result: ${out.scan_status}. ${out.scan_detail}`;
              },
            },
          ]}
        />
      </section>

      <section className="min-w-0 space-y-2" aria-label="Plans">
        <h3 className="font-semibold">Plans</h3>
        <p className="text-sm text-muted">
          Prices are shown to visitors, but online payment is not switched on: visitors can only
          send an enquiry. Payment providers, tax, invoicing and refund rules must be configured and
          tested before any charge is taken.
        </p>
        <CrudSection<Plan>
          path="/staff/catalog-plans"
          caption="Plans"
          empty="No plans yet."
          newLabel="Add a plan"
          canEdit={admin}
          canCreate={admin}
          fields={[
            { name: "name", label: "Name" },
            {
              name: "kind",
              label: "Model",
              type: "select",
              options: [
                ["one_time", "One-time catalog purchase"],
                ["subscription", "Supplier subscription"],
                ["listing", "Paid listing"],
              ],
            },
            { name: "amount", label: "Price", type: "number" },
            { name: "currency", label: "Currency (ISO 4217)" },
            { name: "description", label: "Description" },
            { name: "active", label: "Show to visitors", type: "checkbox" },
          ]}
          columns={[
            { header: "Plan", render: (r) => r.name },
            { header: "Price", render: (r) => `${r.currency} ${r.amount} (${r.kind})` },
            { header: "Shown", render: (r) => (r.active ? "Yes" : "No") },
          ]}
        />
      </section>

      <section className="min-w-0 space-y-2" aria-label="Enquiries">
        <h3 className="font-semibold">Enquiries</h3>
        <CrudSection<Lead>
          path="/staff/leads"
          caption="Enquiries"
          empty="No enquiries yet."
          canCreate={false}
          canEdit={false}
          fields={[]}
          columns={[
            {
              header: "From",
              render: (r) => (
                <>
                  {r.name}
                  <p className="text-xs text-muted">
                    {r.email}
                    {r.company && ` · ${r.company}`}
                  </p>
                </>
              ),
            },
            {
              header: "Interest",
              render: (r) => (
                <>
                  {r.catalog || r.plan || "General"}
                  {r.message && <p className="text-xs text-muted">{r.message}</p>}
                </>
              ),
            },
            { header: "Status", render: (r) => `${r.status} · ${fmt(r.created_at)}` },
          ]}
          actions={[
            {
              label: "Mark contacted",
              show: (r) => r.status === "new",
              run: (r) => apiSend("POST", `/staff/leads/${r.id}/contacted/`, {}),
            },
            {
              label: "Close",
              show: (r) => r.status !== "closed",
              run: (r) => apiSend("POST", `/staff/leads/${r.id}/closed/`, {}),
            },
          ]}
        />
      </section>
    </div>
  );
}
