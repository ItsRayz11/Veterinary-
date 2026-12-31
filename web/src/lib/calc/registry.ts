import {
  body_surface_area,
  cri_rate,
  daysToHours,
  daily_fluid_need,
  dehydration_deficit,
  dilution,
  drinking_water_dose,
  drip_rate,
  energy_requirement,
  fluid_additive,
  infusion_rate,
  potassium_rate,
  transfusion_volume,
  withdrawal_end,
  type CalcResult,
} from "./engine";

/** Field kinds: plain number, body weight (value + unit), or a date/time. No field has a clinical default. */
export type FieldDef =
  | { name: string; label: string; kind: "number"; hint?: string; optional?: boolean }
  | { name: string; label: string; kind: "select"; hint?: string; options: [string, string][] }
  | { name: string; label: string; kind: "weight"; hint?: string }
  | { name: string; label: string; kind: "datetime"; hint?: string }
  /** A length of time in days (default) or hours; `<name>_unit` holds the choice. */
  | { name: string; label: string; kind: "period"; hint?: string };

export interface OutputDef {
  key: string;
  label: string;
  unit: string;
  places?: number;
}

export interface CalcDef {
  slug: string;
  title: string;
  /** One line for the calculators list; must fit a 375px phone without wrapping. */
  short: string;
  /** The full explanation, shown on the calculator's own page. */
  description: string;
  fields: FieldDef[];
  /** Outputs of optional fields appear only when the result has them. */
  outputs: OutputDef[];
  /** Where a published formula comes from; shown with the steps. */
  source?: { label: string; url: string };
  /** Values are raw strings from the form (weight fields also provide `<name>_unit`). */
  run: (v: Record<string, string>) => CalcResult;
}

type WU = "kg" | "lb" | "g";
const wu = (v: Record<string, string>) => (v.weight_unit || "kg") as WU;

export const CALCULATORS: CalcDef[] = [
  {
    slug: "dilution",
    title: "Dilution",
    short: "Stock and diluent for a target strength",
    description: "How much stock solution and diluent make a target concentration (C1V1 = C2V2).",
    fields: [
      {
        name: "stock_conc",
        label: "Stock concentration",
        kind: "number",
        hint: "Any unit, same as target",
      },
      {
        name: "target_conc",
        label: "Target concentration",
        kind: "number",
        hint: "Same unit as stock",
      },
      { name: "final_volume_ml", label: "Final volume (mL)", kind: "number" },
    ],
    outputs: [
      { key: "stock_volume_ml", label: "Stock solution", unit: "mL" },
      { key: "diluent_ml", label: "Diluent", unit: "mL" },
    ],
    run: (v) =>
      dilution({
        stock_conc: v.stock_conc,
        target_conc: v.target_conc,
        final_volume_ml: v.final_volume_ml,
      }),
  },
  {
    slug: "dehydration-deficit",
    title: "Dehydration deficit",
    short: "Deficit from weight and dehydration",
    description: "Fluid deficit from body weight and estimated dehydration percentage.",
    fields: [
      { name: "weight", label: "Body weight", kind: "weight" },
      {
        name: "dehydration_percent",
        label: "Dehydration (%)",
        kind: "number",
        hint: "Clinical estimate, up to 30",
      },
    ],
    outputs: [{ key: "deficit_ml", label: "Fluid deficit", unit: "mL" }],
    run: (v) =>
      dehydration_deficit({
        weight: v.weight,
        weight_unit: wu(v),
        dehydration_percent: v.dehydration_percent,
      }),
  },
  {
    slug: "daily-fluid-need",
    title: "Daily fluid volume",
    short: "mL per day and per hour",
    description: "Volume per day and per hour from body weight and a fluid rate.",
    fields: [
      { name: "weight", label: "Body weight", kind: "weight" },
      { name: "ml_per_kg_per_day", label: "Fluid rate (mL/kg/day)", kind: "number" },
    ],
    outputs: [
      { key: "ml_per_day", label: "Per day", unit: "mL" },
      { key: "ml_per_hour", label: "Per hour", unit: "mL/h" },
    ],
    run: (v) =>
      daily_fluid_need({
        weight: v.weight,
        weight_unit: wu(v),
        ml_per_kg_per_day: v.ml_per_kg_per_day,
      }),
  },
  {
    slug: "infusion-rate",
    title: "Infusion rate",
    short: "Pump rate in mL/h",
    description: "Pump rate in mL/h for a volume given over a set time.",
    fields: [
      { name: "volume_ml", label: "Volume (mL)", kind: "number" },
      { name: "hours", label: "Duration (hours)", kind: "number" },
    ],
    outputs: [{ key: "ml_per_hour", label: "Rate", unit: "mL/h" }],
    run: (v) => infusion_rate({ volume_ml: v.volume_ml, hours: v.hours }),
  },
  {
    slug: "drip-rate",
    title: "Drip rate",
    short: "Drops per minute, gravity set",
    description: "Drops per minute for a gravity giving set.",
    fields: [
      { name: "volume_ml", label: "Volume (mL)", kind: "number" },
      { name: "hours", label: "Duration (hours)", kind: "number" },
      {
        name: "drops_per_ml",
        label: "Drop factor (drops/mL)",
        kind: "number",
        hint: "Printed on the giving set",
      },
    ],
    outputs: [
      { key: "drops_per_min", label: "Rate", unit: "drops/min" },
      { key: "seconds_per_drop", label: "One drop every", unit: "s" },
    ],
    run: (v) => drip_rate({ volume_ml: v.volume_ml, hours: v.hours, drops_per_ml: v.drops_per_ml }),
  },
  {
    slug: "cri",
    title: "CRI pump rate",
    short: "Pump rate for a mcg/kg/min dose",
    description: "Constant-rate infusion pump rate for a mcg/kg/min dose.",
    fields: [
      { name: "weight", label: "Body weight", kind: "weight" },
      { name: "dose_mcg_per_kg_min", label: "Dose (mcg/kg/min)", kind: "number" },
      {
        name: "concentration_mg_per_ml",
        label: "Concentration (mg/mL)",
        kind: "number",
        hint: "Of the solution in the pump",
      },
    ],
    outputs: [
      { key: "ml_per_hour", label: "Pump rate", unit: "mL/h" },
      { key: "mcg_per_hour", label: "Drug delivered", unit: "mcg/h" },
    ],
    run: (v) =>
      cri_rate({
        weight: v.weight,
        weight_unit: wu(v),
        dose_mcg_per_kg_min: v.dose_mcg_per_kg_min,
        concentration_mg_per_ml: v.concentration_mg_per_ml,
      }),
  },
  {
    slug: "flock-water-dose",
    title: "Flock drinking-water dose",
    short: "Medicine for a flock's drinking water",
    description:
      "Medication concentration and product quantity for a flock treated via drinking water.",
    fields: [
      { name: "birds", label: "Number of birds", kind: "number" },
      { name: "avg_weight_kg", label: "Average bird weight (kg)", kind: "number" },
      { name: "dose_mg_per_kg", label: "Dose (mg/kg body weight/day)", kind: "number" },
      { name: "water_litres_per_day", label: "Flock water intake (L/day)", kind: "number" },
      {
        name: "product_mg_per_g",
        label: "Product strength (mg active per g)",
        kind: "number",
        hint: "From the product label",
      },
    ],
    outputs: [
      { key: "total_mg_per_day", label: "Total active", unit: "mg/day" },
      { key: "mg_per_litre", label: "Concentration in water", unit: "mg/L" },
      { key: "product_g_per_day", label: "Product needed", unit: "g/day" },
    ],
    run: (v) =>
      drinking_water_dose({
        birds: v.birds,
        avg_weight_kg: v.avg_weight_kg,
        dose_mg_per_kg: v.dose_mg_per_kg,
        water_litres_per_day: v.water_litres_per_day,
        product_mg_per_g: v.product_mg_per_g,
      }),
  },
  {
    slug: "withdrawal-date",
    title: "Withdrawal end date",
    short: "Earliest release date after treatment",
    description: "Earliest release date from the last treatment and the label's withdrawal period.",
    fields: [
      { name: "last_treatment", label: "Last treatment", kind: "datetime" },
      {
        name: "withdrawal_period",
        label: "Withdrawal period",
        kind: "period",
        hint: "From the product label",
      },
    ],
    outputs: [],
    run: (v) => {
      const when = new Date(v.last_treatment);
      if (Number.isNaN(when.getTime()))
        throw new Error("Last treatment must be a valid date and time.");
      const hours =
        v.withdrawal_period_unit === "hours"
          ? v.withdrawal_period
          : daysToHours(v.withdrawal_period);
      return withdrawal_end({ last_treatment: when, withdrawal_hours: hours });
    },
  },
  {
    slug: "energy-need",
    title: "Energy and food",
    short: "Daily energy and grams of food",
    description: "Resting energy for a dog or cat, the daily need, and grams of food.",
    fields: [
      { name: "weight", label: "Body weight", kind: "weight" },
      {
        name: "factor",
        label: "Factor",
        kind: "number",
        hint: "Optional. For life stage or illness, from your reference",
        optional: true,
      },
      {
        name: "food_kcal_per_100g",
        label: "Food energy (kcal per 100 g)",
        kind: "number",
        hint: "Optional. Printed on the food pack",
        optional: true,
      },
    ],
    outputs: [
      { key: "rer_kcal", label: "Resting energy", unit: "kcal/day", places: 0 },
      { key: "daily_kcal", label: "Daily need", unit: "kcal/day", places: 0 },
      { key: "food_g", label: "Food", unit: "g/day", places: 0 },
    ],
    source: {
      label: "2021 AAHA Nutrition and Weight Management Guidelines",
      url: "https://www.aaha.org/resources/2021-aaha-nutrition-and-weight-management-guidelines/weight-reduction-in-the-obese-pet/",
    },
    run: (v) =>
      energy_requirement({
        weight: v.weight,
        weight_unit: wu(v),
        factor: v.factor,
        food_kcal_per_100g: v.food_kcal_per_100g,
      }),
  },
  {
    slug: "body-surface-area",
    title: "Body surface area",
    short: "m² from weight, and mg/m² dose",
    description: "Square metres from body weight for dogs and cats, and the total of a mg/m² dose.",
    fields: [
      {
        name: "species",
        label: "Animal",
        kind: "select",
        options: [
          ["dog", "Dog"],
          ["cat", "Cat"],
        ],
      },
      { name: "weight", label: "Body weight", kind: "weight" },
      {
        name: "dose_mg_per_m2",
        label: "Dose (mg/m²)",
        kind: "number",
        hint: "Optional",
        optional: true,
      },
    ],
    outputs: [
      { key: "bsa_m2", label: "Body surface area", unit: "m²", places: 3 },
      { key: "total_mg", label: "Total dose", unit: "mg" },
    ],
    source: {
      label: "MSD Veterinary Manual conversion tables",
      url: "https://www.msdvetmanual.com/multimedia/table/weight-to-body-surface-area-conversion-for-dogs",
    },
    run: (v) =>
      body_surface_area({
        species: v.species,
        weight: v.weight,
        weight_unit: wu(v),
        dose_mg_per_m2: v.dose_mg_per_m2,
      }),
  },
  {
    slug: "fluid-additive",
    title: "Fluid additive",
    short: "Concentrate to add to a fluid bag",
    description: "How much concentrate, such as dextrose, to add to a bag of fluid.",
    fields: [
      { name: "bag_volume_ml", label: "Fluid in the bag (mL)", kind: "number" },
      {
        name: "stock_conc",
        label: "Concentrate strength",
        kind: "number",
        hint: "Any unit, same as target",
      },
      { name: "target_conc", label: "Target strength", kind: "number", hint: "Same unit" },
    ],
    outputs: [
      { key: "add_ml", label: "Add to the full bag", unit: "mL" },
      { key: "swap_ml", label: "Or remove this much, then add the same", unit: "mL" },
    ],
    run: (v) =>
      fluid_additive({
        bag_volume_ml: v.bag_volume_ml,
        stock_conc: v.stock_conc,
        target_conc: v.target_conc,
      }),
  },
  {
    slug: "potassium-rate",
    title: "Potassium rate",
    short: "Per kg and hour, against your maximum",
    description: "Potassium given per kg and hour, checked against the maximum you set.",
    fields: [
      { name: "weight", label: "Body weight", kind: "weight" },
      {
        name: "potassium_mmol_per_l",
        label: "Potassium in the fluid (mmol/L)",
        kind: "number",
        hint: "Total, with what the fluid already holds. 1 mmol = 1 mEq",
      },
      { name: "ml_per_hour", label: "Fluid rate (mL/h)", kind: "number" },
      {
        name: "max_mmol_per_kg_h",
        label: "Your maximum (mmol/kg/h)",
        kind: "number",
        hint: "Optional. Adds a warning and the fastest rate",
        optional: true,
      },
    ],
    outputs: [
      { key: "mmol_per_kg_h", label: "Potassium given", unit: "mmol/kg/h", places: 3 },
      { key: "max_ml_per_hour", label: "Fastest rate at your maximum", unit: "mL/h" },
    ],
    run: (v) =>
      potassium_rate({
        weight: v.weight,
        weight_unit: wu(v),
        potassium_mmol_per_l: v.potassium_mmol_per_l,
        ml_per_hour: v.ml_per_hour,
        max_mmol_per_kg_h: v.max_mmol_per_kg_h,
      }),
  },
  {
    slug: "transfusion-volume",
    title: "Transfusion volume",
    short: "Donor blood to reach a target PCV",
    description: "Donor blood needed to bring a patient's PCV up to a target.",
    fields: [
      { name: "weight", label: "Body weight", kind: "weight" },
      {
        name: "blood_volume_ml_per_kg",
        label: "Blood volume (mL/kg)",
        kind: "number",
        hint: "For the species, from your reference",
      },
      { name: "patient_pcv", label: "Patient PCV (%)", kind: "number" },
      { name: "target_pcv", label: "Target PCV (%)", kind: "number" },
      { name: "donor_pcv", label: "Donor PCV (%)", kind: "number", hint: "Of the unit given" },
    ],
    outputs: [{ key: "transfusion_ml", label: "Volume to give", unit: "mL", places: 0 }],
    source: {
      label: "MSD Veterinary Manual, blood transfusions",
      url: "https://www.msdvetmanual.com/circulatory-system/blood-groups-and-blood-transfusions-in-dogs-and-cats/blood-transfusions-in-dogs-and-cats",
    },
    run: (v) =>
      transfusion_volume({
        weight: v.weight,
        weight_unit: wu(v),
        blood_volume_ml_per_kg: v.blood_volume_ml_per_kg,
        target_pcv: v.target_pcv,
        patient_pcv: v.patient_pcv,
        donor_pcv: v.donor_pcv,
      }),
  },
];

/** Calculators with a page of their own instead of the generic form. */
export const SPECIAL = {
  dose: {
    slug: "dose-calculator",
    title: "Dose",
    short: "mg/kg to total mg and mL",
  },
  sheet: {
    slug: "dose-sheet",
    title: "Dose sheet",
    short: "One weight, all medicines, printable",
  },
  units: {
    slug: "unit-converter",
    title: "Unit converter",
    short: "Weight, volume, temperature, lab units",
  },
} as const;

type Listed = Pick<CalcDef, "slug" | "title" | "short">;
const pick = (...slugs: string[]): Listed[] =>
  slugs.map((s) => CALCULATORS.find((c) => c.slug === s)!);

/** The calculators as the index page shows them. A test checks that none is missing. */
export const CALCULATOR_GROUPS: { title: string; items: Listed[] }[] = [
  {
    title: "Medicines",
    items: [
      SPECIAL.dose,
      SPECIAL.sheet,
      ...pick("dilution", "body-surface-area", "flock-water-dose", "withdrawal-date"),
    ],
  },
  {
    title: "Fluids, infusions and blood",
    items: pick(
      "dehydration-deficit",
      "daily-fluid-need",
      "infusion-rate",
      "drip-rate",
      "cri",
      "fluid-additive",
      "potassium-rate",
      "transfusion-volume",
    ),
  },
  { title: "Nutrition and units", items: [...pick("energy-need"), SPECIAL.units] },
];

export const bySlug = (slug: string) => CALCULATORS.find((c) => c.slug === slug);
