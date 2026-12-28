/**
 * Unit conversion with exact decimals. Weight, volume and length use the legal definitions of the
 * pound, inch and gallon; laboratory units use molar masses (g/mol), so nothing here is clinical.
 */
import Decimal from "decimal.js";
import { CalcError } from "./engine";

export interface Unit {
  id: string;
  label: string;
  /** How many of the quantity's base unit one of these is. */
  factor: Decimal;
  /** Added after the factor (temperature only): base = value x factor + offset. */
  offset?: Decimal;
}
export interface Quantity {
  id: string;
  label: string;
  units: Unit[];
}

const u = (id: string, factor: Decimal.Value, label = id, offset?: Decimal.Value): Unit => ({
  id,
  label,
  factor: new Decimal(factor),
  offset: offset === undefined ? undefined : new Decimal(offset),
});
/** mg/dL and mmol/L (or µmol/L) of one substance; the base is mmol/L. */
const lab = (id: string, label: string, molarMass: string, micro = false): Quantity => ({
  id,
  label,
  units: [
    u("mg/dL", new Decimal(10).div(molarMass)),
    micro ? u("µmol/L", "0.001") : u("mmol/L", 1),
  ],
});

export const QUANTITIES: Quantity[] = [
  {
    id: "weight",
    label: "Weight",
    units: [
      u("kg", 1000),
      u("lb", "453.59237"),
      u("g", 1),
      u("oz", "28.349523125"),
      u("mg", "0.001"),
      u("mcg", "0.000001"),
    ],
  },
  {
    id: "volume",
    label: "Volume",
    units: [
      u("mL", 1),
      u("L", 1000),
      u("US fl oz", "29.5735295625"),
      u("US gal", "3785.411784"),
      u("imp gal", "4546.09", "UK gal"),
    ],
  },
  {
    id: "temperature",
    label: "Temperature",
    units: [u("°C", 1), u("°F", new Decimal(5).div(9), "°F", new Decimal(-160).div(9))],
  },
  {
    id: "length",
    label: "Length",
    units: [u("cm", 1), u("in", "2.54", "inches"), u("ft", "30.48", "feet"), u("m", 100)],
  },
  lab("glucose", "Glucose", "180.156"),
  lab("creatinine", "Creatinine", "113.12", true),
  { ...lab("urea", "Urea nitrogen (BUN) to urea", "28.014") }, // one urea carries two nitrogen atoms
  lab("calcium", "Calcium", "40.078"),
  lab("bilirubin", "Bilirubin", "584.66", true),
  lab("cholesterol", "Cholesterol", "386.65"),
];

/** The value in every other unit of the same quantity. */
export function convert(quantity: Quantity, from: string, value: string) {
  const unit = quantity.units.find((x) => x.id === from);
  if (!unit) throw new CalcError("Choose a unit.");
  let v: Decimal;
  try {
    v = new Decimal(value.trim());
  } catch {
    throw new CalcError("Enter a number.");
  }
  if (!v.isFinite()) throw new CalcError("Enter a number.");
  if (v.lt(0) && quantity.id !== "temperature")
    throw new CalcError("The value cannot be negative.");
  const base = v.mul(unit.factor).add(unit.offset ?? 0);
  return quantity.units
    .filter((x) => x !== unit)
    .map((x) => ({ unit: x, value: base.sub(x.offset ?? 0).div(x.factor) }));
}

/** Six significant digits, without an exponent or trailing zeros. */
export const readable = (d: Decimal) => new Decimal(d.toPrecision(6)).toFixed();
