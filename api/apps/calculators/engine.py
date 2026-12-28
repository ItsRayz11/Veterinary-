"""Deterministic clinical arithmetic. Pure functions, no Django, no I/O.

No dose, limit or species rate is built in. The only fixed coefficients are those of two published
formulas, resting energy and body surface area, each with its source beside it.

Every function takes explicit inputs (rates/concentrations come from the caller, ideally from a
verified DoseRegimen or the product label), validates them, and returns a CalcResult that exposes
the formula, the steps and any warnings. Mirrored in web/src/lib/calc/engine.ts; both are tested
against the same vectors in shared/calc-vectors.json.
"""

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

D = Decimal

WEIGHT_KG_RANGE = (D("0.001"), D("2000"))  # input sanity bounds, not clinical limits
LB_PER_KG = D("2.20462262185")


class CalcError(ValueError):
    """Impossible or missing input. Message is safe to show to the user."""


@dataclass
class CalcResult:
    formula: str
    values: dict[str, Decimal]
    steps: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    extra: dict = field(default_factory=dict)  # non-decimal outputs (e.g. datetimes)


def dec(value, name: str) -> Decimal:
    try:
        d = D(str(value))
    except Exception as exc:
        raise CalcError(f"{name} must be a number.") from exc
    if not d.is_finite():
        raise CalcError(f"{name} must be a finite number.")
    return d


def positive(value, name: str) -> Decimal:
    d = dec(value, name)
    if d <= 0:
        raise CalcError(f"{name} must be greater than zero.")
    return d


def round_display(value: Decimal, places: int = 2) -> Decimal:
    return value.quantize(D(1).scaleb(-places), rounding=ROUND_HALF_UP)


def show_amount(value: Decimal, places: int = 2) -> str:
    """Rounded for reading; a small amount keeps three significant digits, never 0.00."""
    if value != 0 and abs(value) < D(10) ** (1 - places):
        digits = value.quantize(D(1).scaleb(value.adjusted() - 2), rounding=ROUND_HALF_UP)
        return f"{digits.normalize():f}"
    return str(round_display(value, places))


def to_kg(weight, unit: str = "kg") -> Decimal:
    w = positive(weight, "Weight")
    if unit == "kg":
        kg = w
    elif unit == "lb":
        kg = w / LB_PER_KG
    elif unit == "g":
        kg = w / 1000
    else:
        raise CalcError(f"Unsupported weight unit: {unit}")
    lo, hi = WEIGHT_KG_RANGE
    if not lo <= kg <= hi:
        raise CalcError(f"Weight must be between {lo} and {hi} kg.")
    return kg


def percent_to_mg_per_ml(percent) -> CalcResult:
    p = positive(percent, "Percent")
    if p > 100:
        raise CalcError("Percent (w/v) cannot exceed 100.")
    v = p * 10
    return CalcResult("mg/mL = % (w/v) x 10", {"mg_per_ml": v}, [f"{p}% x 10 = {v} mg/mL"])


def mg_to_ml(dose_mg, concentration_mg_per_ml) -> CalcResult:
    mg, c = positive(dose_mg, "Dose"), positive(concentration_mg_per_ml, "Concentration")
    v = mg / c
    return CalcResult("mL = mg / (mg/mL)", {"volume_ml": v}, [f"{mg} mg / {c} mg/mL = {v} mL"])


def ml_to_mg(volume_ml, concentration_mg_per_ml) -> CalcResult:
    ml, c = positive(volume_ml, "Volume"), positive(concentration_mg_per_ml, "Concentration")
    mg = ml * c
    return CalcResult("mg = mL x (mg/mL)", {"dose_mg": mg}, [f"{ml} mL x {c} mg/mL = {mg} mg"])


def dose_calc(
    weight, dose_mg_per_kg, concentration_mg_per_ml, weight_unit="kg", max_dose_mg=None
) -> CalcResult:
    """Total mg and mL for a mg/kg dose. Warns (never silently clips) above the sourced maximum."""
    kg = to_kg(weight, weight_unit)
    rate = positive(dose_mg_per_kg, "Dose rate")
    conc = positive(concentration_mg_per_ml, "Concentration")
    total_mg = kg * rate
    volume = total_mg / conc
    steps = []
    if weight_unit != "kg":
        steps.append(f"Weight: {weight} {weight_unit} = {kg} kg")
    steps += [
        f"Total dose: {kg} kg x {rate} mg/kg = {total_mg} mg",
        f"Volume: {total_mg} mg / {conc} mg/mL = {volume} mL",
    ]
    warnings = []
    if max_dose_mg is not None:
        cap = positive(max_dose_mg, "Maximum dose")
        if total_mg > cap:
            warnings.append(
                f"Calculated dose {show_amount(total_mg)} mg exceeds the referenced maximum "
                f"of {cap} mg. Verify before administering."
            )
    return CalcResult(
        "total mg = weight (kg) x dose (mg/kg); volume mL = total mg / concentration (mg/mL)",
        {"weight_kg": kg, "total_mg": total_mg, "volume_ml": volume},
        steps,
        warnings,
    )


def dilution(stock_conc, target_conc, final_volume_ml) -> CalcResult:
    """C1 x V1 = C2 x V2. Concentrations in the same unit."""
    c1, c2 = positive(stock_conc, "Stock concentration"), positive(target_conc, "Target")
    v2 = positive(final_volume_ml, "Final volume")
    if c2 > c1:
        raise CalcError("Target concentration cannot be higher than the stock concentration.")
    v1 = c2 * v2 / c1
    return CalcResult(
        "V1 = (C2 x V2) / C1; diluent = V2 - V1",
        {"stock_volume_ml": v1, "diluent_ml": v2 - v1},
        [f"V1 = ({c2} x {v2}) / {c1} = {v1} mL", f"Diluent = {v2} - {v1} = {v2 - v1} mL"],
    )


def dehydration_deficit(weight, dehydration_percent, weight_unit="kg") -> CalcResult:
    kg = to_kg(weight, weight_unit)
    pct = positive(dehydration_percent, "Dehydration")
    if pct > 30:
        raise CalcError("Dehydration above 30% is outside the calculator's input range.")
    deficit = kg * pct * 10
    return CalcResult(
        "deficit (mL) = weight (kg) x dehydration (%) x 10",
        {"deficit_ml": deficit},
        [f"{kg} kg x {pct}% x 10 = {deficit} mL"],
    )


def daily_fluid_need(weight, ml_per_kg_per_day, weight_unit="kg") -> CalcResult:
    """Maintenance/replacement volume for a caller-supplied mL/kg/day rate (rate not built in)."""
    kg = to_kg(weight, weight_unit)
    rate = positive(ml_per_kg_per_day, "Fluid rate")
    ml = kg * rate
    return CalcResult(
        "mL/day = weight (kg) x rate (mL/kg/day)",
        {"ml_per_day": ml, "ml_per_hour": ml / 24},
        [f"{kg} kg x {rate} mL/kg/day = {ml} mL/day", f"{ml} / 24 = {ml / 24} mL/h"],
    )


def infusion_rate(volume_ml, hours) -> CalcResult:
    v, h = positive(volume_ml, "Volume"), positive(hours, "Duration")
    return CalcResult(
        "mL/h = volume / hours", {"ml_per_hour": v / h}, [f"{v} / {h} = {v / h} mL/h"]
    )


def drip_rate(volume_ml, hours, drops_per_ml) -> CalcResult:
    v, h, df = (
        positive(volume_ml, "Volume"),
        positive(hours, "Duration"),
        positive(drops_per_ml, "Drop factor"),
    )
    per_min = v * df / (h * 60)
    return CalcResult(
        "drops/min = volume (mL) x drop factor (gtt/mL) / (hours x 60)",
        {"drops_per_min": per_min, "seconds_per_drop": 60 / per_min},
        [f"{v} x {df} / ({h} x 60) = {per_min} drops/min"],
    )


def cri_rate(weight, dose_mcg_per_kg_min, concentration_mg_per_ml, weight_unit="kg") -> CalcResult:
    """Constant-rate infusion pump rate (mL/h) for a mcg/kg/min dose."""
    kg = to_kg(weight, weight_unit)
    dose = positive(dose_mcg_per_kg_min, "CRI dose")
    conc = positive(concentration_mg_per_ml, "Concentration")
    mcg_per_hour = dose * kg * 60
    ml_per_hour = mcg_per_hour / (conc * 1000)
    return CalcResult(
        "mL/h = dose (mcg/kg/min) x weight (kg) x 60 / (concentration (mg/mL) x 1000)",
        {"ml_per_hour": ml_per_hour, "mcg_per_hour": mcg_per_hour},
        [
            f"{dose} mcg/kg/min x {kg} kg x 60 = {mcg_per_hour} mcg/h",
            f"{mcg_per_hour} / ({conc} x 1000) = {ml_per_hour} mL/h",
        ],
    )


def drinking_water_dose(
    birds, avg_weight_kg, dose_mg_per_kg, water_litres_per_day, product_mg_per_g
) -> CalcResult:
    """Flock medication via drinking water: mg/L to achieve a mg/kg body-weight dose."""
    n = positive(birds, "Number of birds")
    bw = to_kg(avg_weight_kg, "kg")
    rate = positive(dose_mg_per_kg, "Dose rate")
    water = positive(water_litres_per_day, "Daily water intake (whole flock)")
    potency = positive(product_mg_per_g, "Product strength (mg active per g)")
    total_mg = n * bw * rate
    conc = total_mg / water
    product_g = total_mg / potency
    return CalcResult(
        "total mg = birds x avg weight (kg) x dose (mg/kg); mg/L = total mg / water (L/day); "
        "product g = total mg / strength (mg/g)",
        {"total_mg_per_day": total_mg, "mg_per_litre": conc, "product_g_per_day": product_g},
        [
            f"{n} x {bw} kg x {rate} mg/kg = {total_mg} mg/day",
            f"{total_mg} mg / {water} L = {conc} mg/L",
            f"{total_mg} mg / {potency} mg/g = {product_g} g product/day",
        ],
        ["Assumes all birds drink the stated water volume; check actual intake."],
    )


def _optional(value) -> bool:
    return value is None or str(value).strip() == ""


# Resting energy: 2021 AAHA Nutrition and Weight Management Guidelines, Box 1.
RER_COEFFICIENT, RER_EXPONENT = D(70), D("0.75")
# Body surface area: K in the MSD/Merck Veterinary Manual conversion tables for dogs and cats.
BSA_K = {"dog": D("10.1"), "cat": D("10.0")}
FORMULA_PLACES = D("0.000001")  # powers are irrational: both engines round them here


def energy_requirement(
    weight, factor=None, food_kcal_per_100g=None, weight_unit="kg"
) -> CalcResult:
    """Resting energy; also the daily need (with a factor) and food weight (with its energy)."""
    kg = to_kg(weight, weight_unit)
    rer = (RER_COEFFICIENT * kg**RER_EXPONENT).quantize(FORMULA_PLACES, rounding=ROUND_HALF_UP)
    values = {"rer_kcal": rer}
    steps = [f"RER = 70 x {kg}^0.75 = {rer} kcal/day"]
    daily = rer
    if not _optional(factor):
        f = positive(factor, "Factor")
        daily = rer * f
        values["daily_kcal"] = daily
        steps.append(f"Daily need = {rer} x {f} = {daily} kcal/day")
    if not _optional(food_kcal_per_100g):
        density = positive(food_kcal_per_100g, "Food energy")
        values["food_g"] = daily * 100 / density
        steps.append(f"Food = {daily} x 100 / {density} = {values['food_g']} g/day")
    return CalcResult(
        "RER (kcal/day) = 70 x weight (kg)^0.75; daily need = RER x factor", values, steps
    )


def body_surface_area(weight, species, dose_mg_per_m2=None, weight_unit="kg") -> CalcResult:
    kg = to_kg(weight, weight_unit)
    k = BSA_K.get(species)
    if k is None:
        raise CalcError("Choose dog or cat: the formula is published for these two only.")
    grams = kg * 1000
    m2 = (k * grams ** (D(2) / D(3)) / 10000).quantize(FORMULA_PLACES, rounding=ROUND_HALF_UP)
    values = {"bsa_m2": m2}
    steps = [f"BSA = {k} x {grams.normalize():f}^(2/3) / 10000 = {m2} m2"]
    if not _optional(dose_mg_per_m2):
        rate = positive(dose_mg_per_m2, "Dose rate")
        values["total_mg"] = m2 * rate
        steps.append(f"Total dose = {m2} m2 x {rate} mg/m2 = {values['total_mg']} mg")
    return CalcResult("BSA (m2) = K x weight (g)^(2/3) / 10000", values, steps)


def fluid_additive(bag_volume_ml, stock_conc, target_conc) -> CalcResult:
    """Stock to add to a full bag that holds none of the substance yet (both ways of doing it)."""
    bag = positive(bag_volume_ml, "Fluid volume")
    c1, c2 = positive(stock_conc, "Stock concentration"), positive(target_conc, "Target")
    if c2 >= c1:
        raise CalcError("Target concentration must be lower than the stock concentration.")
    add, swap = bag * c2 / (c1 - c2), bag * c2 / c1
    return CalcResult(
        "added to the bag: V = bag x C2 / (C1 - C2); "
        "same volume taken out first: V = bag x C2 / C1",
        {"add_ml": add, "swap_ml": swap},
        [
            f"Added: {bag} x {c2} / ({c1} - {c2}) = {add} mL",
            f"Taken out first: {bag} x {c2} / {c1} = {swap} mL",
        ],
    )


def potassium_rate(
    weight, potassium_mmol_per_l, ml_per_hour, max_mmol_per_kg_h=None, weight_unit="kg"
) -> CalcResult:
    """Potassium an animal receives per kg and hour. The maximum is the caller's, never built in."""
    kg = to_kg(weight, weight_unit)
    conc = positive(potassium_mmol_per_l, "Potassium in the fluid")
    rate = positive(ml_per_hour, "Fluid rate")
    given = conc * rate / 1000 / kg
    values = {"mmol_per_kg_h": given}
    steps = [f"{conc} mmol/L x {rate} mL/h / 1000 / {kg} kg = {given} mmol/kg/h"]
    warnings = []
    if not _optional(max_mmol_per_kg_h):
        cap = positive(max_mmol_per_kg_h, "Maximum")
        values["max_ml_per_hour"] = cap * kg * 1000 / conc
        steps.append(
            f"Fastest rate: {cap} x {kg} x 1000 / {conc} = {values['max_ml_per_hour']} mL/h"
        )
        if given > cap:
            warnings.append(
                f"This gives {show_amount(given, 3)} mmol/kg/h, "
                f"above the maximum of {cap} you entered."
            )
    return CalcResult(
        "mmol/kg/h = potassium (mmol/L) x rate (mL/h) / 1000 / weight (kg)", values, steps, warnings
    )


def transfusion_volume(
    weight, blood_volume_ml_per_kg, target_pcv, patient_pcv, donor_pcv, weight_unit="kg"
) -> CalcResult:
    """Donor blood for a target PCV (formula: MSD/Merck Veterinary Manual, Blood Transfusions)."""
    kg = to_kg(weight, weight_unit)
    volume = positive(blood_volume_ml_per_kg, "Blood volume")
    target = positive(target_pcv, "Target PCV")
    patient = positive(patient_pcv, "Patient PCV")
    donor = positive(donor_pcv, "Donor PCV")
    if max(target, patient, donor) >= 100:
        raise CalcError("PCV must be below 100%.")
    if target <= patient:
        raise CalcError("Target PCV must be higher than the patient's PCV.")
    if target >= donor:
        raise CalcError("Target PCV must be lower than the donor's PCV.")
    ml = kg * volume * (target - patient) / donor
    return CalcResult(
        "mL = weight (kg) x blood volume (mL/kg) x (target PCV - patient PCV) / donor PCV",
        {"transfusion_ml": ml},
        [f"{kg} x {volume} x ({target} - {patient}) / {donor} = {ml} mL"],
    )


def withdrawal_end(last_treatment: datetime, withdrawal_hours) -> CalcResult:
    """Earliest date/time products may enter the food chain. Hours come from a sourced record."""
    h = dec(withdrawal_hours, "Withdrawal period")
    if h < 0:
        raise CalcError("Withdrawal period cannot be negative.")
    end = last_treatment + timedelta(hours=float(h))
    return CalcResult(
        "end = last treatment + withdrawal period",
        {"withdrawal_hours": h},
        [f"{last_treatment.isoformat()} + {h} h = {end.isoformat()}"],
        extra={"eligible_from": end},
    )
