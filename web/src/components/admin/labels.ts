/** Plain words for the names the API uses. An unknown name is still made readable, never hidden. */

export const words = (s: string) => {
  const t = s.replace(/[_-]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const MODELS: Record<string, string> = {
  "clinical.careschedule": "Care schedules",
  "clinical.clinicalnote": "Safety notes",
  "clinical.doseregimen": "Doses",
  "clinical.interaction": "Interactions",
  "clinical.withdrawalperiod": "Withdrawal periods",
  "clinical.withdrawalstatement": "Withdrawal statements",
  "companies.company": "Companies",
  "education.flashcard": "Flashcards",
  "education.lesson": "Lessons",
  "education.question": "Questions",
  "pharma.generic": "Generics",
  "pharma.product": "Products",
  "pharma.productregistration": "Registrations",
  "universities.university": "Universities",
};
export const modelName = (key: string) => MODELS[key] ?? words(key.split(".").at(-1) ?? key);

const TASKS: Record<string, string> = {
  "link-check": "Check source links",
  feeds: "Read feeds",
  "data-sources": "Check official lists",
  "universities-sync": "Import universities",
  "review-pipeline": "Review pipeline",
  autopilot: "Publish checked facts",
  reminders: "Send reminders",
  "staff-digest": "Staff digest",
  "exchange-rates": "Exchange rates",
  "shop-prices": "Shop prices",
  newsroom: "Newsroom",
};
export const taskName = (key: string) => TASKS[key] ?? words(key);

/** A job's result as "Checked 120 · Failed 0" instead of JSON. */
export function summaryText(value: unknown): string {
  if (value === null || value === undefined || value === "") return "none";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return value.length ? value.map(summaryText).join(", ") : "none";
  if (typeof value === "object")
    return Object.entries(value)
      .map(([k, v]) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? `${words(k)} (${summaryText(v)})`
          : `${words(k)} ${summaryText(v)}`,
      )
      .join(" · ");
  return String(value);
}
