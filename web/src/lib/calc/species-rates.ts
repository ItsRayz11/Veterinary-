/**
 * Published maintenance fluid rates by animal, for the daily fluid calculator.
 *
 * Clinical values: each figure was read on the linked page, and none is shown until a veterinarian
 * has checked it and `reviewedOn` holds the date (docs/CLINICAL_GOVERNANCE.md, rule 2).
 */
export interface SpeciesRate {
  id: string;
  label: string;
  /** mL/kg/day. `max` only when the source gives a range. */
  min: string;
  max?: string;
  source: string;
  url: string;
  /** ISO date of the veterinarian's check; null keeps the row hidden. */
  reviewedOn: string | null;
}

export const SPECIES_RATES: SpeciesRate[] = [
  {
    id: "dog",
    label: "Dog (adult)",
    min: "60",
    source: "American Animal Hospital Association",
    url: "https://www.aaha.org/newstat/publications/fluid-therapy-determining-routes-and-rates-of-fluid-administration/",
    reviewedOn: null,
  },
  {
    id: "cat",
    label: "Cat (adult)",
    min: "40",
    source: "American Animal Hospital Association",
    url: "https://www.aaha.org/newstat/publications/fluid-therapy-determining-routes-and-rates-of-fluid-administration/",
    reviewedOn: null,
  },
  {
    id: "horse",
    label: "Horse (adult)",
    min: "40",
    max: "60",
    source: "Current Concepts in Fluid Therapy in Horses",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8039297/",
    reviewedOn: null,
  },
];

export const reviewedRates = (rows: SpeciesRate[] = SPECIES_RATES) =>
  rows.filter((r) => r.reviewedOn !== null);
