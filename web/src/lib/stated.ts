/**
 * What a register says about a product, read from the text saved at import. Imported products carry
 * their composition, form and target species there rather than in separate fields. The words are the
 * source's own: nothing is calculated or completed.
 */
export interface Stated {
  composition: string[];
  facts: [string, string][];
  /** The regulator's own document about this product. */
  spc: string | null;
}

const LABELS: [string, string][] = [
  ["Target species", "Target species"],
  ["Form", "Form"],
  ["Dosage form", "Form"],
  ["Route", "Route"],
  ["Therapeutic group", "Therapeutic group"],
  ["Distribution category", "Distribution category"],
  ["Territory", "Territory"],
  ["Health Canada status", "Health Canada status"],
  ["US FDA marketing category", "US marketing category"],
];
const COMPOSITION = /Composition as stated by the source: ([^\n]+)/;
const SPC = /Summary of product characteristics: (https:\/\/\S+)/;

export function parseStated(description: string | null | undefined): Stated {
  const text = description ?? "";
  const first = text.split("\n\n").filter((p) => !COMPOSITION.test(p))[0] ?? "";
  const facts: [string, string][] = [];
  for (const [label, shown] of LABELS) {
    // The value ends at the next "Label: ", at the end of a sentence before one, or at the end.
    const m = new RegExp(
      `(?:^|; |\\. )${label}: (.+?)(?=; [A-Z][A-Za-z ]+: |\\. [A-Z][A-Za-z ]+[:;]|\\.?$)`,
    ).exec(first);
    if (m) facts.push([shown, m[1]]);
  }
  const composition = (COMPOSITION.exec(text)?.[1] ?? "")
    .split(/; | \| /)
    // DailyMed writes "per 1 1" for "in one tablet, chew or dose".
    .map((x) =>
      x
        .replace(/ per 1 1$/, " per unit")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
  return { composition, facts, spc: SPC.exec(text)?.[1] ?? null };
}

export interface CompositionRow {
  name: string;
  /** Empty when the source names the ingredient without a strength. */
  strength: string;
}

const AMOUNT =
  /^(.+?)[\s:.…–-]+(\d[\d.,]*\s?(?:mg|mcg|µg|ug|g|gm|gram|grams|kg|iu|i\.u\.?|miu|units?|%|ml|l|cfu|w\/w|w\/v|ppm)(?![a-z]).*)$/i;
const BASIS = /^(?:each|every|per)\b.*(?:contains?|:)\s*:?$/i;

/**
 * The stated composition as table rows. A line is split only where an amount clearly starts, so the
 * words stay the source's own; anything else is kept whole. "Each 100 ml contains:" becomes the basis.
 */
export function compositionRows(lines: string[]): { basis: string; rows: CompositionRow[] } {
  const basis = lines.filter((x) => BASIS.test(x)).map((x) => x.replace(/[\s:]+$/, ""));
  const rows = lines
    .filter((x) => !BASIS.test(x))
    .map((x) => {
      const m = AMOUNT.exec(x);
      return m ? { name: m[1].trim(), strength: m[2].trim() } : { name: x, strength: "" };
    });
  // Two bases cannot be told apart in one table: keep every line as it was written.
  if (basis.length > 1) return { basis: "", rows: lines.map((x) => ({ name: x, strength: "" })) };
  return { basis: basis[0] ?? "", rows };
}
