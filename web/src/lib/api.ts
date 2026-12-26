import { notFound } from "next/navigation";

/** Server-side base URL of the Django API. Browser code uses same-origin /api via next.config rewrites. */
const API_URL = process.env.API_URL ?? "http://127.0.0.1:8000";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 10_000;

/**
 * Seconds a server-side API read stays cached. Hourly keeps the API (which sleeps when idle on its
 * free host) and the web functions out of the path of crawlers and repeat visits; content changes
 * show within the hour (docs/HOSTING.md). Pass a smaller value only with a reason, or 0 for reads that
 * must be live (search).
 */
export const API_REVALIDATE = 3600;

/**
 * A 404 is a genuine "no such record" only when the Django API itself answered: DRF replies with
 * JSON and the response carries no `x-vercel-error`. A platform 404 (no deployment behind
 * API_URL, wrong host or prefix) is a plain-text/HTML page, which means the service is down or
 * misconfigured, not that the visitor asked for something missing.
 */
function isApiNotFound(res: Response): boolean {
  return (
    !res.headers.has("x-vercel-error") &&
    (res.headers.get("content-type") ?? "").includes("application/json")
  );
}

/** True when the data service could not be reached or failed (not a "no such record" answer). */
export function isOutage(e: unknown): boolean {
  return e instanceof ApiError && e.status >= 500;
}

export async function apiGet<T>(path: string, revalidate = API_REVALIDATE): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1${path}`, {
      next: { revalidate },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError("The data service is currently unreachable.", 503);
  }
  if (res.status === 404) {
    if (isApiNotFound(res)) notFound();
    throw new ApiError("The data service is currently unreachable.", 503);
  }
  if (res.status === 502 || res.status === 503 || res.status === 504) {
    throw new ApiError("The data service is currently unreachable.", 503);
  }
  if (res.status >= 500) {
    throw new ApiError("The data service returned an unexpected error.", 502);
  }
  if (!res.ok) throw new ApiError(`Data service returned ${res.status}.`, res.status);
  return (await res.json()) as T;
}

/**
 * A list for one block of a page, whether the endpoint pages its answer or not. A refused request
 * (4xx) leaves the block empty instead of taking the page down. An unreachable data service is
 * different: throwing makes Next keep serving the last good cached page instead of caching an
 * empty one for an hour.
 */
export async function apiList<T>(path: string): Promise<T[]> {
  try {
    const data = await apiGet<T[] | { results?: T[] }>(path);
    return Array.isArray(data) ? data : (data.results ?? []);
  } catch (e) {
    if (isOutage(e)) throw e;
    return [];
  }
}

export interface Status {
  code: string;
  label: string;
  is_development_data: boolean;
  is_unverified_import?: boolean;
  /** official_listing | clinically_reviewed | manufacturer_supplied | pending */
  tier?: string;
  tier_label?: string;
  clinically_reviewed?: boolean;
  /** Detail pages only: false keeps the page out of search engines (country coverage). */
  indexable?: boolean;
  reviewed_at: string | null;
}

export interface Provenance {
  regulator: string;
  jurisdiction: string;
  jurisdiction_code: string;
  regulatory_status: string;
  source_url: string;
  attribution: string;
  licence_url: string;
  last_checked_at: string | null;
  clinical_review: string;
}

export interface SourceRef {
  id: number;
  title: string;
  publisher: string;
  url: string;
  doi: string;
  type: string;
  publication_date: string | null;
  locator: string;
}

export interface Brand {
  brand_name: string;
  slug: string;
  generic: string;
  generic_name: string;
  manufacturer: { name: string; slug: string; country: string };
  countries: string[];
  /** "application" is a request for registration, never an approval. */
  listing_kind?: string;
  status: Status;
}

export interface Dose {
  id: number;
  species: string;
  species_name: string;
  indication: string | null;
  /** Optional: an API that has not been updated yet does not send it. */
  indication_slug?: string | null;
  route: string;
  country: string | null;
  dose_min: string;
  dose_max: string;
  dose_unit: string;
  interval_hours: string | null;
  duration_min_days: number | null;
  duration_max_days: number | null;
  max_single_dose: string | null;
  max_single_dose_unit: string | null;
  notes: string;
  status: Status;
  calculator_ready: boolean;
  sources: SourceRef[];
}

export interface Note {
  id: number;
  kind: string;
  species: string | null;
  text: string;
  status: Status;
  sources: SourceRef[];
}

export interface GenericDetail {
  name: string;
  slug: string;
  drug_class: string | null;
  synonyms: string[];
  ingredients: string[];
  description: string;
  mechanism: string;
  status: Status;
  sources: SourceRef[];
  doses: Dose[];
  notes: Note[];
  brands: Brand[];
  disclaimer: string;
}

export interface Alternatives {
  /** Every other listed brand; `items` holds the first ones only. */
  total: number;
  items: {
    brand_name: string;
    slug: string;
    manufacturer: string;
    listing_kind: string;
    countries: string[];
    packs: string[];
  }[];
}

export interface ProductDetail extends Brand {
  category: string;
  description: string;
  is_biologic: boolean;
  listing_kind?: "unspecified" | "registered" | "application";
  listing_kind_label?: string;
  marketing_holder: string | null;
  ingredients: {
    name: string;
    strength: string;
    unit: string;
    per: string | null;
    per_value: string;
  }[];
  packs: { form: string; size: string; unit: string }[];
  registrations: {
    country: string;
    number: string;
    status: string;
    record_status: Status;
    provenance?: Provenance;
  }[];
  withdrawal_periods: {
    country: string;
    species: string;
    commodity: string;
    route: string;
    duration_value: string;
    duration_unit: string;
    regimen_note: string;
    regulatory_status: string;
    status: Status;
  }[];
  /** The official label's own withdrawal wording, once a veterinarian has checked it. */
  withdrawal_statements?: { country: string; text: string; url: string; status: Status }[];
  labels?: { country: string; url: string; photos: string[]; photo_credit: string }[];
  /** These two are optional: an API that has not been updated yet does not send them. */
  alternatives?: Alternatives;
  /** What the generic's page holds, so links to it never lead to a missing section. */
  reference?: { dose_species: string[]; safety_notes: number };
  sources: SourceRef[];
}

export interface CompanyDetail {
  name: string;
  slug: string;
  country: string;
  website: string;
  description: string;
  roles: string[];
  verified_profile: boolean;
  status: Status;
  products: Brand[];
}

export interface PriceRow {
  id: number;
  pack: string;
  pack_id: number;
  country: string;
  region: string;
  city: string;
  currency: string;
  price_type: string;
  amount: string;
  origin: string;
  source: { title: string; url: string } | null;
  observed_on: string;
  last_verified: string | null;
}

export interface PriceSeries {
  pack_id: number;
  pack: string;
  country: string;
  region: string;
  city: string;
  price_type: string;
  currency: string;
  points: { date: string; amount: string }[];
  latest: string;
  min: string;
  max: string;
  change: string | null;
  change_percent: string | null;
  direction: "up" | "down" | "same" | "none";
}

export interface RegionComparison {
  pack: string;
  country: string;
  price_type: string;
  currency: string;
  regions: { region: string; amount: string; observed_on: string }[];
  spread: string;
  spread_percent: string;
}

export interface ShopPriceRow {
  title: string;
  brand: string;
  product: string;
  shop: string;
  country: string;
  currency: string;
  amount: string;
  converted: Record<string, string>;
  in_stock: boolean;
  url: string;
  seen_on: string;
}

export interface Prices {
  /** Optional: an API that has not been updated yet does not send these. */
  shops?: ShopPriceRow[];
  similar?: ShopPriceRow[];
  display_currencies?: string[];
  rates?: { as_of: string; name: string; url: string } | null;
  current: PriceRow[];
  history: PriceRow[];
  analytics: { series: PriceSeries[]; region_comparison: RegionComparison[] };
  note: string;
}

export interface Page<T> {
  count: number;
  next: string | null;
  results: T[];
}

/** Every row of a paginated list endpoint (follows `?page=`, capped so a bad count cannot loop). */
export async function apiGetAll<T>(path: string, revalidate = API_REVALIDATE): Promise<T[]> {
  const sep = path.includes("?") ? "&" : "?";
  const out: T[] = [];
  for (let page = 1; page <= 40; page++) {
    const data = await apiGet<Page<T> | T[]>(`${path}${sep}page=${page}`, revalidate);
    if (Array.isArray(data)) return data;
    out.push(...data.results);
    if (!data.next) break;
  }
  return out;
}

export interface UniversityImage {
  url: string;
  page_url: string;
  credit: string;
  license: string;
  license_url: string;
}

export interface UniversityBrief {
  name: string;
  slug: string;
  country: string;
  country_name: string;
  city: string;
  image: UniversityImage | null;
  status: Status;
}

export interface UniversityDetail extends UniversityBrief {
  website: string;
  summary: string;
  founded_year: number | null;
  latitude: string | null;
  longitude: string | null;
  source_url: string;
  source_license: string;
  wikidata_id: string;
  past_papers: {
    course: string;
    degree: string;
    year: number;
    exam_type: string;
    url: string;
    license_note: string;
  }[];
}
