/**
 * Questions for the calculation practice test. The numbers are invented and no medicine is named, so
 * nothing here reads as a dose. Answers and worked steps come from the tested calculation engine.
 */
import {
  dilution,
  dose_calc,
  drip_rate,
  infusion_rate,
  mg_to_ml,
  percent_to_mg_per_ml,
  roundDisplay,
  type CalcResult,
} from "./engine";

export interface Question {
  topic: string;
  text: string;
  unit: string;
  /** Rounded to two decimals, as the reader is asked to answer. */
  answer: string;
  steps: string[];
}

/** Small seeded generator (mulberry32): the same seed always gives the same test. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pick = <T>(from: readonly T[]) => T;
type Maker = (pick: Pick) => Question;

const question = (
  topic: string,
  text: string,
  unit: string,
  r: CalcResult,
  key: string,
): Question => ({ topic, text, unit, answer: roundDisplay(r.values[key], 2), steps: r.steps });

const MAKERS: Maker[] = [
  (pick) => {
    const [weight, rate, conc] = [
      pick([4, 8, 12, 15, 24, 32]),
      pick([1, 2, 4, 5]),
      pick([10, 20, 50]),
    ];
    return question(
      "Dose volume",
      `An animal weighs ${weight} kg. The prescribed rate is ${rate} mg/kg and the solution holds ${conc} mg/mL. How many mL do you give?`,
      "mL",
      dose_calc({ weight, dose_mg_per_kg: rate, concentration_mg_per_ml: conc }),
      "volume_ml",
    );
  },
  (pick) => {
    const [weight, rate] = [pick([120, 250, 330, 480, 600]), pick([0.5, 1.5, 3, 7])];
    return question(
      "Total dose",
      `An animal weighs ${weight} kg and the prescribed rate is ${rate} mg/kg. How many mg is the total dose?`,
      "mg",
      dose_calc({ weight, dose_mg_per_kg: rate, concentration_mg_per_ml: 1 }),
      "total_mg",
    );
  },
  (pick) => {
    const [weight, rate, conc] = [pick([11, 22, 44, 66]), pick([2, 5, 10]), pick([25, 50])];
    return question(
      "Weight in pounds",
      `An animal weighs ${weight} lb. The prescribed rate is ${rate} mg/kg and the solution holds ${conc} mg/mL. How many mL do you give?`,
      "mL",
      dose_calc({
        weight,
        weight_unit: "lb",
        dose_mg_per_kg: rate,
        concentration_mg_per_ml: conc,
      }),
      "volume_ml",
    );
  },
  (pick) => {
    const percent = pick([0.5, 1, 2.5, 7.5, 12, 20]);
    return question(
      "Percent solutions",
      `A solution is labelled ${percent}% (w/v). How many mg are in each mL?`,
      "mg/mL",
      percent_to_mg_per_ml({ percent }),
      "mg_per_ml",
    );
  },
  (pick) => {
    const [mg, conc] = [pick([75, 140, 360, 900]), pick([20, 40, 100])];
    return question(
      "mg to mL",
      `You need ${mg} mg from a solution of ${conc} mg/mL. How many mL is that?`,
      "mL",
      mg_to_ml({ dose_mg: mg, concentration_mg_per_ml: conc }),
      "volume_ml",
    );
  },
  (pick) => {
    const [stock, target, volume] = [pick([20, 25, 50]), pick([1, 2, 5]), pick([100, 250, 500])];
    return question(
      "Dilution",
      `You have a ${stock}% stock solution and need ${volume} mL at ${target}%. How many mL of stock do you use?`,
      "mL",
      dilution({ stock_conc: stock, target_conc: target, final_volume_ml: volume }),
      "stock_volume_ml",
    );
  },
  (pick) => {
    const [volume, hours] = [pick([300, 500, 750, 1000]), pick([4, 6, 8, 12])];
    return question(
      "Infusion rate",
      `${volume} mL of fluid is to run over ${hours} hours. What is the rate in mL per hour?`,
      "mL/h",
      infusion_rate({ volume_ml: volume, hours }),
      "ml_per_hour",
    );
  },
  (pick) => {
    const [volume, hours, drops] = [
      pick([240, 500, 1000]),
      pick([4, 5, 8]),
      pick([10, 15, 20, 60]),
    ];
    return question(
      "Drip rate",
      `${volume} mL of fluid is to run over ${hours} hours through a set that gives ${drops} drops per mL. How many drops per minute is that?`,
      "drops/min",
      drip_rate({ volume_ml: volume, hours, drops_per_ml: drops }),
      "drops_per_min",
    );
  },
];

export const QUESTION_KINDS = MAKERS.length;

/** `count` questions: every kind once before any repeats, no question twice. */
export function practiceTest(seed: number, count = 10): Question[] {
  const random = seeded(seed);
  const pick: Pick = (from) => from[Math.floor(random() * from.length)];
  const out: Question[] = [];
  while (out.length < count) {
    const round = [...MAKERS];
    while (round.length && out.length < count) {
      const make = round.splice(Math.floor(random() * round.length), 1)[0];
      let q = make(pick);
      while (out.some((o) => o.text === q.text)) q = make(pick);
      out.push(q);
    }
  }
  return out;
}

/** Right when it matches the two-decimal answer; a slip of 0.01 from rounding early is accepted. */
export function isCorrect(typed: string, answer: string): boolean {
  const value = Number(typed.trim().replace(",", "."));
  return typed.trim() !== "" && Math.abs(value - Number(answer)) <= 0.0100001;
}
