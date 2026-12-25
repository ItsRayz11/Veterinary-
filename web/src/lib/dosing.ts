import Decimal from "decimal.js";

/** Reply of /generics/<slug>/dosing/ (api/apps/pharma/dosing.py): reviewed doses only. */
export interface DosingDose {
  id: number;
  species: string;
  species_name: string;
  indication: string | null;
  route: string;
  country: string | null;
  dose_min: string;
  dose_max: string;
  dose_unit: string;
  interval_hours: string | null;
  max_single_dose: string | null;
  max_single_dose_unit: string | null;
  product: string | null;
  product_name: string | null;
  sources: { id: number; title: string; url: string }[];
}
export interface DosingProduct {
  slug: string;
  name: string;
  country: string;
  mg_per_ml: string | null;
  composition: string;
}
export interface Dosing {
  name: string;
  slug: string;
  doses: DosingDose[];
  products: DosingProduct[];
}

const PER_MG: Record<string, string> = { mg: "1", mcg: "0.001", g: "1000" };

/** An amount in mg, or null for units that are not a mass (IU, mL). Exact decimals. */
export function toMg(value: string | null, unit: string | null): string | null {
  const factor = PER_MG[(unit ?? "").replace(/\/kg$/, "")];
  return value && factor ? new Decimal(value).mul(factor).toString() : null;
}

const plain = (v: string) => new Decimal(v).toString();

export function doseLabel(d: DosingDose): string {
  const range =
    plain(d.dose_min) === plain(d.dose_max)
      ? plain(d.dose_min)
      : `${plain(d.dose_min)} to ${plain(d.dose_max)}`;
  return [
    `${range} ${d.dose_unit} ${d.route}`,
    d.interval_hours && `every ${plain(d.interval_hours)} h`,
    d.indication,
    d.product_name && `${d.product_name} label`,
    d.country,
  ]
    .filter(Boolean)
    .join(", ");
}
