/**
 * Deterministic clinical arithmetic (client mirror of api/apps/calculators/engine.py).
 * Pure functions, exact decimals. Rates, limits and concentrations are inputs; the only fixed
 * coefficients are those of the two published formulas below (resting energy, body surface area).
 * Both engines are tested against shared/calc-vectors.json. Field names are snake_case on purpose.
 */
import Decimal from "decimal.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export class CalcError extends Error {}

export interface CalcResult {
  formula: string;
  values: Record<string, Decimal>;
  steps: string[];
  warnings: string[];
  eligible_from?: Date;
}

type Num = string | number;

const LB_PER_KG = new Decimal("2.20462262185");
const WEIGHT_KG_RANGE: [Decimal, Decimal] = [new Decimal("0.001"), new Decimal("2000")];

function dec(value: Num, name: string): Decimal {
  if (typeof value === "string" && value.trim() === "")
    throw new CalcError(`${name} must be a number.`);
  let d: Decimal;
  try {
    d = new Decimal(value);
  } catch {
    throw new CalcError(`${name} must be a number.`);
  }
  if (!d.isFinite()) throw new CalcError(`${name} must be a finite number.`);
  return d;
}

function positive(value: Num, name: string): Decimal {
  const d = dec(value, name);
  if (d.lte(0)) throw new CalcError(`${name} must be greater than zero.`);
  return d;
}

export function roundDisplay(value: Decimal, places = 2): string {
  return value.toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toFixed(places);
}

/**
 * A result as people read it: rounded to `places`, but a small amount keeps three significant
 * digits, so the dose of a very small animal is never shown as 0.00.
 */
export function showAmount(value: Decimal, places = 2): string {
  const small = !value.isZero() && value.abs().lt(new Decimal(10).pow(1 - places));
  return small ? value.toSignificantDigits(3).toFixed() : roundDisplay(value, places);
}

export function toKg(weight: Num, unit: "kg" | "lb" | "g" = "kg"): Decimal {
  const w = positive(weight, "Weight");
  const kg = unit === "kg" ? w : unit === "lb" ? w.div(LB_PER_KG) : w.div(1000);
  const [lo, hi] = WEIGHT_KG_RANGE;
  if (kg.lt(lo) || kg.gt(hi)) throw new CalcError(`Weight must be between ${lo} and ${hi} kg.`);
  return kg;
}

const result = (
  formula: string,
  values: Record<string, Decimal>,
  steps: string[],
  warnings: string[] = [],
): CalcResult => ({ formula, values, steps, warnings });

export function percent_to_mg_per_ml(a: { percent: Num }): CalcResult {
  const p = positive(a.percent, "Percent");
  if (p.gt(100)) throw new CalcError("Percent (w/v) cannot exceed 100.");
  const v = p.mul(10);
  return result("mg/mL = % (w/v) x 10", { mg_per_ml: v }, [`${p} x 10 = ${v} mg/mL`]);
}

export function mg_to_ml(a: { dose_mg: Num; concentration_mg_per_ml: Num }): CalcResult {
  const mg = positive(a.dose_mg, "Dose");
  const c = positive(a.concentration_mg_per_ml, "Concentration");
  const v = mg.div(c);
  return result("mL = mg / (mg/mL)", { volume_ml: v }, [`${mg} mg / ${c} mg/mL = ${v} mL`]);
}

export function ml_to_mg(a: { volume_ml: Num; concentration_mg_per_ml: Num }): CalcResult {
  const ml = positive(a.volume_ml, "Volume");
  const c = positive(a.concentration_mg_per_ml, "Concentration");
  const mg = ml.mul(c);
  return result("mg = mL x (mg/mL)", { dose_mg: mg }, [`${ml} mL x ${c} mg/mL = ${mg} mg`]);
}

export function dose_calc(a: {
  weight: Num;
  dose_mg_per_kg: Num;
  concentration_mg_per_ml: Num;
  weight_unit?: "kg" | "lb" | "g";
  max_dose_mg?: Num | null;
}): CalcResult {
  const unit = a.weight_unit ?? "kg";
  const kg = toKg(a.weight, unit);
  const rate = positive(a.dose_mg_per_kg, "Dose rate");
  const conc = positive(a.concentration_mg_per_ml, "Concentration");
  const total = kg.mul(rate);
  const volume = total.div(conc);
  const steps: string[] = [];
  if (unit !== "kg") steps.push(`Weight: ${a.weight} ${unit} = ${kg} kg`);
  steps.push(`Total dose: ${kg} kg x ${rate} mg/kg = ${total} mg`);
  steps.push(`Volume: ${total} mg / ${conc} mg/mL = ${volume} mL`);
  const warnings: string[] = [];
  if (a.max_dose_mg != null) {
    const cap = positive(a.max_dose_mg, "Maximum dose");
    if (total.gt(cap)) {
      warnings.push(
        `Calculated dose ${showAmount(total)} mg exceeds the referenced maximum of ${cap} mg. Verify before administering.`,
      );
    }
  }
  return result(
    "total mg = weight (kg) x dose (mg/kg); volume mL = total mg / concentration (mg/mL)",
    { weight_kg: kg, total_mg: total, volume_ml: volume },
    steps,
    warnings,
  );
}

export function dilution(a: {
  stock_conc: Num;
  target_conc: Num;
  final_volume_ml: Num;
}): CalcResult {
  const c1 = positive(a.stock_conc, "Stock concentration");
  const c2 = positive(a.target_conc, "Target");
  const v2 = positive(a.final_volume_ml, "Final volume");
  if (c2.gt(c1))
    throw new CalcError("Target concentration cannot be higher than the stock concentration.");
  const v1 = c2.mul(v2).div(c1);
  return result(
    "V1 = (C2 x V2) / C1; diluent = V2 - V1",
    { stock_volume_ml: v1, diluent_ml: v2.sub(v1) },
    [`V1 = (${c2} x ${v2}) / ${c1} = ${v1} mL`, `Diluent = ${v2} - ${v1} = ${v2.sub(v1)} mL`],
  );
}

export function dehydration_deficit(a: {
  weight: Num;
  dehydration_percent: Num;
  weight_unit?: "kg" | "lb" | "g";
}): CalcResult {
  const kg = toKg(a.weight, a.weight_unit ?? "kg");
  const pct = positive(a.dehydration_percent, "Dehydration");
  if (pct.gt(30))
    throw new CalcError("Dehydration above 30% is outside the calculator's input range.");
  const deficit = kg.mul(pct).mul(10);
  return result("deficit (mL) = weight (kg) x dehydration (%) x 10", { deficit_ml: deficit }, [
    `${kg} kg x ${pct}% x 10 = ${deficit} mL`,
  ]);
}

export function daily_fluid_need(a: {
  weight: Num;
  ml_per_kg_per_day: Num;
  weight_unit?: "kg" | "lb" | "g";
}): CalcResult {
  const kg = toKg(a.weight, a.weight_unit ?? "kg");
  const rate = positive(a.ml_per_kg_per_day, "Fluid rate");
  const ml = kg.mul(rate);
  return result(
    "mL/day = weight (kg) x rate (mL/kg/day)",
    { ml_per_day: ml, ml_per_hour: ml.div(24) },
    [`${kg} kg x ${rate} mL/kg/day = ${ml} mL/day`, `${ml} / 24 = ${ml.div(24)} mL/h`],
  );
}

export function infusion_rate(a: { volume_ml: Num; hours: Num }): CalcResult {
  const v = positive(a.volume_ml, "Volume");
  const h = positive(a.hours, "Duration");
  const rate = v.div(h);
  return result("mL/h = volume / hours", { ml_per_hour: rate }, [`${v} / ${h} = ${rate} mL/h`]);
}

export function drip_rate(a: { volume_ml: Num; hours: Num; drops_per_ml: Num }): CalcResult {
  const v = positive(a.volume_ml, "Volume");
  const h = positive(a.hours, "Duration");
  const df = positive(a.drops_per_ml, "Drop factor");
  const perMin = v.mul(df).div(h.mul(60));
  return result(
    "drops/min = volume (mL) x drop factor (gtt/mL) / (hours x 60)",
    { drops_per_min: perMin, seconds_per_drop: new Decimal(60).div(perMin) },
    [`${v} x ${df} / (${h} x 60) = ${perMin} drops/min`],
  );
}

export function cri_rate(a: {
  weight: Num;
  dose_mcg_per_kg_min: Num;
  concentration_mg_per_ml: Num;
  weight_unit?: "kg" | "lb" | "g";
}): CalcResult {
  const kg = toKg(a.weight, a.weight_unit ?? "kg");
  const dose = positive(a.dose_mcg_per_kg_min, "CRI dose");
  const conc = positive(a.concentration_mg_per_ml, "Concentration");
  const mcgPerHour = dose.mul(kg).mul(60);
  const mlPerHour = mcgPerHour.div(conc.mul(1000));
  return result(
    "mL/h = dose (mcg/kg/min) x weight (kg) x 60 / (concentration (mg/mL) x 1000)",
    { ml_per_hour: mlPerHour, mcg_per_hour: mcgPerHour },
    [
      `${dose} mcg/kg/min x ${kg} kg x 60 = ${mcgPerHour} mcg/h`,
      `${mcgPerHour} / (${conc} x 1000) = ${mlPerHour} mL/h`,
    ],
  );
}

export function drinking_water_dose(a: {
  birds: Num;
  avg_weight_kg: Num;
  dose_mg_per_kg: Num;
  water_litres_per_day: Num;
  product_mg_per_g: Num;
}): CalcResult {
  const n = positive(a.birds, "Number of birds");
  const bw = toKg(a.avg_weight_kg, "kg");
  const rate = positive(a.dose_mg_per_kg, "Dose rate");
  const water = positive(a.water_litres_per_day, "Daily water intake (whole flock)");
  const potency = positive(a.product_mg_per_g, "Product strength (mg active per g)");
  const total = n.mul(bw).mul(rate);
  const conc = total.div(water);
  const productG = total.div(potency);
  return result(
    "total mg = birds x avg weight (kg) x dose (mg/kg); mg/L = total mg / water (L/day); product g = total mg / strength (mg/g)",
    { total_mg_per_day: total, mg_per_litre: conc, product_g_per_day: productG },
    [
      `${n} x ${bw} kg x ${rate} mg/kg = ${total} mg/day`,
      `${total} mg / ${water} L = ${conc} mg/L`,
      `${total} mg / ${potency} mg/g = ${productG} g product/day`,
    ],
    ["Assumes all birds drink the stated water volume; check actual intake."],
  );
}

const given = (v: Num | null | undefined): v is Num => v != null && String(v).trim() !== "";

/** Body surface area: K in the MSD/Merck Veterinary Manual conversion tables for dogs and cats. */
const BSA_K: Record<string, Decimal> = { dog: new Decimal("10.1"), cat: new Decimal("10") };
/** Powers are irrational: both engines round them to six places. */
const formula6 = (d: Decimal) => d.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);

/** Resting energy: 2021 AAHA Nutrition and Weight Management Guidelines, Box 1. */
export function energy_requirement(a: {
  weight: Num;
  factor?: Num | null;
  food_kcal_per_100g?: Num | null;
  weight_unit?: "kg" | "lb" | "g";
}): CalcResult {
  const kg = toKg(a.weight, a.weight_unit ?? "kg");
  const rer = formula6(kg.pow("0.75").mul(70));
  const values: Record<string, Decimal> = { rer_kcal: rer };
  const steps = [`RER = 70 x ${kg}^0.75 = ${rer} kcal/day`];
  let daily = rer;
  if (given(a.factor)) {
    const f = positive(a.factor, "Factor");
    daily = rer.mul(f);
    values.daily_kcal = daily;
    steps.push(`Daily need = ${rer} x ${f} = ${daily} kcal/day`);
  }
  if (given(a.food_kcal_per_100g)) {
    const density = positive(a.food_kcal_per_100g, "Food energy");
    values.food_g = daily.mul(100).div(density);
    steps.push(`Food = ${daily} x 100 / ${density} = ${values.food_g} g/day`);
  }
  return result("RER (kcal/day) = 70 x weight (kg)^0.75; daily need = RER x factor", values, steps);
}

export function body_surface_area(a: {
  weight: Num;
  species: string;
  dose_mg_per_m2?: Num | null;
  weight_unit?: "kg" | "lb" | "g";
}): CalcResult {
  const kg = toKg(a.weight, a.weight_unit ?? "kg");
  if (!Object.hasOwn(BSA_K, a.species))
    throw new CalcError("Choose dog or cat: the formula is published for these two only.");
  const k = BSA_K[a.species];
  const grams = kg.mul(1000);
  const m2 = formula6(grams.pow(new Decimal(2).div(3)).mul(k).div(10000));
  const values: Record<string, Decimal> = { bsa_m2: m2 };
  const steps = [`BSA = ${k} x ${grams}^(2/3) / 10000 = ${m2} m2`];
  if (given(a.dose_mg_per_m2)) {
    const rate = positive(a.dose_mg_per_m2, "Dose rate");
    values.total_mg = m2.mul(rate);
    steps.push(`Total dose = ${m2} m2 x ${rate} mg/m2 = ${values.total_mg} mg`);
  }
  return result("BSA (m2) = K x weight (g)^(2/3) / 10000", values, steps);
}

/** Stock to add to a full bag that holds none of the substance yet (both ways of doing it). */
export function fluid_additive(a: {
  bag_volume_ml: Num;
  stock_conc: Num;
  target_conc: Num;
}): CalcResult {
  const bag = positive(a.bag_volume_ml, "Fluid volume");
  const c1 = positive(a.stock_conc, "Stock concentration");
  const c2 = positive(a.target_conc, "Target");
  if (c2.gte(c1))
    throw new CalcError("Target concentration must be lower than the stock concentration.");
  const add = bag.mul(c2).div(c1.sub(c2));
  const swap = bag.mul(c2).div(c1);
  return result(
    "added to the bag: V = bag x C2 / (C1 - C2); same volume taken out first: V = bag x C2 / C1",
    { add_ml: add, swap_ml: swap },
    [
      `Added: ${bag} x ${c2} / (${c1} - ${c2}) = ${add} mL`,
      `Taken out first: ${bag} x ${c2} / ${c1} = ${swap} mL`,
    ],
  );
}

/** Potassium an animal receives per kg and hour. The maximum is the reader's, never built in. */
export function potassium_rate(a: {
  weight: Num;
  potassium_mmol_per_l: Num;
  ml_per_hour: Num;
  max_mmol_per_kg_h?: Num | null;
  weight_unit?: "kg" | "lb" | "g";
}): CalcResult {
  const kg = toKg(a.weight, a.weight_unit ?? "kg");
  const conc = positive(a.potassium_mmol_per_l, "Potassium in the fluid");
  const rate = positive(a.ml_per_hour, "Fluid rate");
  const perKg = conc.mul(rate).div(1000).div(kg);
  const values: Record<string, Decimal> = { mmol_per_kg_h: perKg };
  const steps = [`${conc} mmol/L x ${rate} mL/h / 1000 / ${kg} kg = ${perKg} mmol/kg/h`];
  const warnings: string[] = [];
  if (given(a.max_mmol_per_kg_h)) {
    const cap = positive(a.max_mmol_per_kg_h, "Maximum");
    values.max_ml_per_hour = cap.mul(kg).mul(1000).div(conc);
    steps.push(`Fastest rate: ${cap} x ${kg} x 1000 / ${conc} = ${values.max_ml_per_hour} mL/h`);
    if (perKg.gt(cap))
      warnings.push(
        `This gives ${showAmount(perKg, 3)} mmol/kg/h, above the maximum of ${cap} you entered.`,
      );
  }
  return result(
    "mmol/kg/h = potassium (mmol/L) x rate (mL/h) / 1000 / weight (kg)",
    values,
    steps,
    warnings,
  );
}

/** Donor blood for a target PCV (formula: MSD/Merck Veterinary Manual, Blood Transfusions). */
export function transfusion_volume(a: {
  weight: Num;
  blood_volume_ml_per_kg: Num;
  target_pcv: Num;
  patient_pcv: Num;
  donor_pcv: Num;
  weight_unit?: "kg" | "lb" | "g";
}): CalcResult {
  const kg = toKg(a.weight, a.weight_unit ?? "kg");
  const volume = positive(a.blood_volume_ml_per_kg, "Blood volume");
  const target = positive(a.target_pcv, "Target PCV");
  const patient = positive(a.patient_pcv, "Patient PCV");
  const donor = positive(a.donor_pcv, "Donor PCV");
  if (Decimal.max(target, patient, donor).gte(100)) throw new CalcError("PCV must be below 100%.");
  if (target.lte(patient)) throw new CalcError("Target PCV must be higher than the patient's PCV.");
  if (target.gte(donor)) throw new CalcError("Target PCV must be lower than the donor's PCV.");
  const ml = kg.mul(volume).mul(target.sub(patient)).div(donor);
  return result(
    "mL = weight (kg) x blood volume (mL/kg) x (target PCV - patient PCV) / donor PCV",
    { transfusion_ml: ml },
    [`${kg} x ${volume} x (${target} - ${patient}) / ${donor} = ${ml} mL`],
  );
}

/** Labels state withdrawal in days or hours; the calculation runs in hours. */
export const daysToHours = (days: Num) => dec(days, "Withdrawal period").mul(24).toString();

export function withdrawal_end(a: { last_treatment: Date; withdrawal_hours: Num }): CalcResult {
  const h = dec(a.withdrawal_hours, "Withdrawal period");
  if (h.lt(0)) throw new CalcError("Withdrawal period cannot be negative.");
  const end = new Date(a.last_treatment.getTime() + h.mul(3600_000).toNumber());
  const r = result("end = last treatment + withdrawal period", { withdrawal_hours: h }, [
    `${a.last_treatment.toISOString()} + ${h} h = ${end.toISOString()}`,
  ]);
  r.eligible_from = end;
  return r;
}

/** Registry used by the shared-vector tests and generic calculator UI. */
export const ENGINE = {
  percent_to_mg_per_ml,
  mg_to_ml,
  ml_to_mg,
  dose_calc,
  dilution,
  dehydration_deficit,
  daily_fluid_need,
  infusion_rate,
  drip_rate,
  cri_rate,
  drinking_water_dose,
  energy_requirement,
  body_surface_area,
  fluid_additive,
  potassium_rate,
  transfusion_volume,
} as const;
