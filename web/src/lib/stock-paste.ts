/** Reads a stock list pasted from a spreadsheet (tab or comma separated, first line = headings). */

export interface StockRow {
  brand: string;
  contains?: string;
  maker?: string;
  pack?: string;
  quantity?: number;
  low_at?: number;
  price?: string | null;
  expires_on?: string | null;
}

const HEADINGS: Record<string, keyof StockRow> = Object.fromEntries(
  (
    [
      ["brand", "medicine medicinename name brand brandname product productname item itemname"],
      ["contains", "contains ingredient activeingredient generic genericname salt formula"],
      ["maker", "maker company manufacturer mfg"],
      ["pack", "pack packsize packing size"],
      ["quantity", "quantity qty stock instock balance left"],
      ["low_at", "low lowat lowlevel reorder reorderlevel minimum min"],
      ["price", "price rate mrp retailprice saleprice"],
      ["expires_on", "expiry expirydate expires expireson exp"],
    ] as [keyof StockRow, string][]
  ).flatMap(([field, words]) => words.split(" ").map((w) => [w, field])),
);

function cells(line: string, sep: string): string[] {
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && quoted && line[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (ch === '"' && (quoted || cell.trim() === "")) quoted = !quoted;
    else if (ch === sep && !quoted) {
      out.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  return [...out, cell.trim()];
}

/** "2027-05-31" or "05/2027" (the last day of that month). Day/month order is never guessed. */
function expiry(text: string): string | null {
  if (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(text)) return text;
  const m = /^(0?[1-9]|1[0-2])[/-](20\d\d)$/.exec(text);
  if (!m) return null;
  const last = new Date(Date.UTC(Number(m[2]), Number(m[1]), 0)).getUTCDate();
  return `${m[2]}-${m[1].padStart(2, "0")}-${last}`;
}

export interface ParsedStock {
  rows: StockRow[];
  error: string | null;
  /** Headings not understood: their columns are not saved, and the owner is told so. */
  ignored: string[];
}

export function parseStock(text: string): ParsedStock {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const fail = (error: string) => ({ rows: [], error, ignored: [] });
  if (lines.length < 2) return fail("Paste the headings and at least one row.");
  const sep = lines[0].includes("\t") ? "\t" : ",";
  const headings = cells(lines[0], sep);
  const ignored = headings.filter((h) => h && !HEADINGS[h.toLowerCase().replace(/[^a-z]/g, "")]);
  const fields = headings.map((h) => HEADINGS[h.toLowerCase().replace(/[^a-z]/g, "")]);
  if (!fields.includes("brand")) return fail("One column must have the heading “Name”.");

  const rows: StockRow[] = [];
  for (const [i, line] of lines.slice(1).entries()) {
    const at = `Row ${i + 1}`;
    const row: StockRow = { brand: "" };
    for (const [c, value] of cells(line, sep).entries()) {
      const field = fields[c];
      if (!field) continue;
      if (field === "quantity" || field === "low_at") {
        const n = value.replace(/,/g, "");
        if (!/^\d*$/.test(n)) return fail(`${at}: “${value}” is not a whole number.`);
        if (n) row[field] = Number(n); // an empty cell is "not counted", never zero
      } else if (field === "price") {
        const n = value.replace(/,/g, "");
        if (!/^(\d+(\.\d{1,2})?)?$/.test(n)) return fail(`${at}: “${value}” is not a price.`);
        row.price = n || null;
      } else if (field === "expires_on") {
        row.expires_on = value ? expiry(value) : null;
        if (value && !row.expires_on)
          return fail(`${at}: write the expiry as 2027-05-31 or 05/2027, not “${value}”.`);
      } else row[field] = value;
    }
    if (!row.brand) return fail(`${at} has no name.`);
    rows.push(row);
  }
  return { rows, error: null, ignored };
}
