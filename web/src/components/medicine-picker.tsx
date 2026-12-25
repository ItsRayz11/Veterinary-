"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Field, Select, TextInput } from "@/components/ui/forms";
import { apiFetch } from "@/lib/client-api";
import { doseLabel, type Dosing, type DosingDose, type DosingProduct } from "@/lib/dosing";

interface Drug {
  name: string;
  slug: string;
}

/**
 * Choose a medicine, then the animal and product: the reviewed dose and the stated strength are
 * handed to the calculator. When no dose has been checked by a veterinarian it says so and leaves
 * the rate for the person to type from the label; it never fills in an unreviewed number.
 */
export function MedicinePicker({
  onDose,
  onProduct,
  onMedicine,
}: {
  onDose: (dose: DosingDose | null) => void;
  onProduct: (product: DosingProduct | null) => void;
  onMedicine: (name: string) => void;
}) {
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<Drug[]>([]);
  const [data, setData] = useState<Dosing | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const [species, setSpecies] = useState("");
  const [doseId, setDoseId] = useState("");
  const [product, setProduct] = useState("");

  useEffect(() => {
    if (q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      apiFetch<{ generics: Drug[] }>(`/search?q=${encodeURIComponent(q)}`)
        .then((d) => live && setOptions(d?.generics ?? []))
        .catch(() => {});
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  async function choose(slug: string) {
    setQ("");
    setOptions([]);
    setState("loading");
    try {
      const d = await apiFetch<Dosing>(`/generics/${slug}/dosing/`);
      if (!d) throw new Error("no data");
      setData(d);
      setState("idle");
      onMedicine(d.name);
      pickSpecies("", d);
      pickProduct("", d);
    } catch {
      setState("failed");
    }
  }

  function pickSpecies(slug: string, d = data) {
    setSpecies(slug);
    const rows = d?.doses.filter((x) => x.species === slug) ?? [];
    pickDose(rows.length === 1 ? String(rows[0].id) : "", d);
  }

  function pickDose(id: string, d = data) {
    setDoseId(id);
    const dose = d?.doses.find((x) => String(x.id) === id) ?? null;
    onDose(dose);
    // A dose from one product's label brings that product's strength with it.
    if (dose?.product) pickProduct(dose.product, d);
  }

  function pickProduct(slug: string, d = data) {
    setProduct(slug);
    onProduct(d?.products.find((x) => x.slug === slug) ?? null);
  }

  const shown = q.trim().length >= 2 ? options : [];
  const animals = [...new Map(data?.doses.map((d) => [d.species, d.species_name])).entries()];
  const doses = data?.doses.filter((d) => d.species === species) ?? [];
  const dose = doses.find((d) => String(d.id) === doseId);
  const chosen = data?.products.find((p) => p.slug === product);

  return (
    <div className="space-y-3">
      <Field id="medicine" label="Medicine">
        <TextInput
          id="medicine"
          value={q}
          autoComplete="off"
          placeholder={data ? `${data.name} (type to change)` : "Type a medicine name"}
          onChange={(e) => setQ(e.target.value)}
        />
      </Field>
      {shown.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Matching medicines">
          {shown.map((o) => (
            <li key={o.slug}>
              <button
                type="button"
                className="min-h-11 rounded-full border border-border bg-surface px-3 text-sm hover:border-primary"
                onClick={() => choose(o.slug)}
              >
                {o.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {state === "loading" && <p className="text-sm text-muted">Loading…</p>}
      {state === "failed" && (
        <p role="alert" className="text-sm text-danger">
          Could not load this medicine. Please try again.
        </p>
      )}
      {data && state === "idle" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {animals.length > 0 ? (
            <Field id="dose-animal" label="Animal">
              <Select
                id="dose-animal"
                value={species}
                onChange={(e) => pickSpecies(e.target.value)}
              >
                <option value="">Choose an animal</option>
                {animals.map(([slug, name]) => (
                  <option key={slug} value={slug}>
                    {name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <p className="self-end text-sm text-muted">
              No checked dose for {data.name} yet. Type the rate from the product label.
            </p>
          )}
          {data.products.length > 0 && (
            <Field id="dose-product" label="Product">
              <Select
                id="dose-product"
                value={product}
                onChange={(e) => pickProduct(e.target.value)}
              >
                <option value="">Choose a product</option>
                {data.products.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name} ({p.country}){p.mg_per_ml ? `, ${p.mg_per_ml} mg/mL` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {doses.length > 1 && (
            <div className="sm:col-span-2">
              <Field id="dose-row" label="Dose">
                <Select id="dose-row" value={doseId} onChange={(e) => pickDose(e.target.value)}>
                  <option value="">Choose a dose</option>
                  {doses.map((d) => (
                    <option key={d.id} value={d.id}>
                      {doseLabel(d)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          )}
          {dose && (
            <p className="text-sm sm:col-span-2">
              {doseLabel(dose)}
              {dose.sources.map((s) => (
                <span key={s.id} className="text-muted">
                  {" "}
                  ·{" "}
                  {s.url ? (
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="underline"
                    >
                      {s.title}
                    </a>
                  ) : (
                    s.title
                  )}
                </span>
              ))}
            </p>
          )}
          {chosen && !chosen.mg_per_ml && (
            <p className="text-sm text-muted sm:col-span-2">
              {chosen.composition
                ? `Stated composition: ${chosen.composition}. `
                : "The register does not state a strength for this product. "}
              Enter the strength in mg/mL from the label.{" "}
              <Link href={`/products/${chosen.slug}`} prefetch={false} className="underline">
                Open product
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
