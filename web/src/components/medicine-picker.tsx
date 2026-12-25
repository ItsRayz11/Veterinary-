"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Field, Select, TextInput } from "@/components/ui/forms";
import { apiFetch } from "@/lib/client-api";
import { useSpecies } from "@/lib/use-species";
import { doseLabel, type Dosing, type DosingDose, type DosingProduct } from "@/lib/dosing";

interface Found {
  generics: { name: string; slug: string; brands?: string[] }[];
  products?: { name: string; slug: string; generic: string; generic_slug?: string }[];
}
interface Option {
  key: string;
  generic: string;
  /** Set when the person picked a brand: that product is chosen with it. */
  product?: string;
  main: string;
  also: string;
}

/** Some medicines are known by brand and others by generic name, so each option shows both. */
function toOptions(d: Found | null): Option[] {
  const generics = (d?.generics ?? []).map((g) => ({
    key: `g-${g.slug}`,
    generic: g.slug,
    main: g.name,
    also: (g.brands ?? []).join(", "),
  }));
  const brands = (d?.products ?? [])
    .filter((p) => p.generic_slug)
    .map((p) => ({
      key: `p-${p.slug}`,
      generic: p.generic_slug!,
      product: p.slug,
      main: p.name,
      also: p.generic,
    }));
  return [...generics, ...brands];
}

/**
 * Choose a medicine by generic or brand name, then the animal and product: the reviewed dose and the stated strength are
 * handed to the calculator. When no dose has been checked by a veterinarian it says so and leaves
 * the rate for the person to type from the label; it never fills in an unreviewed number.
 */
export function MedicinePicker({
  onDose,
  onProduct,
  onMedicine,
  onAnimal,
}: {
  onDose: (dose: DosingDose | null) => void;
  onProduct: (product: DosingProduct | null) => void;
  onMedicine: (name: string) => void;
  onAnimal: (slug: string) => void;
}) {
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<Option[]>([]);
  const [data, setData] = useState<Dosing | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const [species, setSpecies] = useState("");
  const [doseId, setDoseId] = useState("");
  const [product, setProduct] = useState("");
  const allAnimals = useSpecies();

  useEffect(() => {
    if (q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      apiFetch<Found>(`/search?q=${encodeURIComponent(q)}`)
        .then((d) => live && setOptions(toOptions(d)))
        .catch(() => {});
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  async function choose(o: Option) {
    setQ("");
    setOptions([]);
    setState("loading");
    try {
      const d = await apiFetch<Dosing>(
        `/generics/${o.generic}/dosing/${o.product ? `?product=${encodeURIComponent(o.product)}` : ""}`,
      );
      if (!d) throw new Error("no data");
      setData(d);
      setState("idle");
      onMedicine(o.product ? `${o.main} (${d.name})` : d.name);
      pickProduct(o.product ?? "", d);
      // An animal chosen before the medicine stays chosen.
      pickSpecies(species, d, o.product ?? "");
    } catch {
      setState("failed");
    }
  }

  function pickSpecies(slug: string, d = data, brand = product) {
    setSpecies(slug);
    onAnimal(slug);
    const rows = d?.doses.filter((x) => x.species === slug) ?? [];
    pickDose(rows.length === 1 ? String(rows[0].id) : "", d, brand);
  }

  function pickDose(id: string, d = data, brand = product) {
    setDoseId(id);
    const dose = d?.doses.find((x) => String(x.id) === id) ?? null;
    onDose(dose);
    // A dose from one product's label brings that product's strength with it, unless the person has
    // already chosen the product in their hand.
    if (dose?.product && !brand) pickProduct(dose.product, d);
  }

  function pickProduct(slug: string, d = data) {
    setProduct(slug);
    onProduct(d?.products.find((x) => x.slug === slug) ?? null);
  }

  const shown = q.trim().length >= 2 ? options : [];
  // Every animal can be chosen; the ones with a checked dose for this medicine come first.
  const dosed = new Map(data?.doses.map((d) => [d.species, d.species_name]));
  const others = allAnimals.filter((s) => !dosed.has(s.slug));
  const animalName = dosed.get(species) ?? allAnimals.find((s) => s.slug === species)?.name;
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
          placeholder={data ? `${data.name} (type to change)` : "Generic or brand name"}
          onChange={(e) => setQ(e.target.value)}
        />
      </Field>
      {shown.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Matching medicines">
          {shown.map((o) => (
            <li key={o.key}>
              <button
                type="button"
                className="min-h-11 max-w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 py-1.5 text-left text-sm hover:border-primary"
                onClick={() => choose(o)}
              >
                <span className="font-medium">{o.main}</span>
                {o.also && <span className="block text-xs text-muted">{o.also}</span>}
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
      {state === "idle" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="dose-animal" label="Animal">
            <Select id="dose-animal" value={species} onChange={(e) => pickSpecies(e.target.value)}>
              <option value="">Choose an animal</option>
              {dosed.size > 0 && (
                <optgroup label={`Checked dose of ${data!.name}`}>
                  {[...dosed].map(([slug, name]) => (
                    <option key={slug} value={slug}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              )}
              {others.length > 0 && (
                <optgroup label={dosed.size > 0 ? "Other animals" : "Animals"}>
                  {others.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </Field>
          {data && data.products.length > 0 && (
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
          {data && (species || dosed.size === 0) && doses.length === 0 && (
            <p className="text-sm text-muted sm:col-span-2">
              No checked dose for {data.name}
              {animalName ? ` in ${animalName.toLowerCase()}` : ""} yet. Type the rate from the
              product label.
            </p>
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
