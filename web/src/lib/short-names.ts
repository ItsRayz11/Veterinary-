/** Short second lines for list rows. The page a row opens always has the full text. */

/**
 * Brand names that fit one phone line, then how many are left: "Amoxi-Drop, Amoxi-Mast +31". Without
 * a `total` the list may itself be cut short, so it ends in "and more" and never claims a number.
 */
export function brandLine(brands: string[], total?: number, room = 30): string {
  if (!brands.length) return "";
  const shown: string[] = [];
  let used = 0;
  for (const b of brands) {
    if (used + b.length > room) continue;
    shown.push(b);
    used += b.length + 2;
  }
  // Every name is too long for the line: say how many, or show the shortest, which may wrap.
  if (!shown.length && total && total > 1) return `${total} brands`;
  if (!shown.length) shown.push(brands.reduce((a, b) => (b.length < a.length ? b : a)));
  const left = (total ?? brands.length) - shown.length;
  if (left <= 0) return shown.join(", ");
  return shown.join(", ") + (total === undefined ? " and more" : ` +${left}`);
}

/** Drops the "[08e136]" suffix the importer adds to keep long combinations apart. */
export const readableName = (name: string) => name.replace(/\s*\[[0-9a-f]{6}\]$/, "");

/** A combination's first two ingredients and the number of others: "A + B + 3 more". */
export function ingredientLine(name: string): string {
  const parts = readableName(name).split(" + ");
  const counted = /^(\d+) more$/.exec(parts.at(-1) ?? "");
  if (counted) parts.pop();
  const total = parts.length + Number(counted?.[1] ?? 0);
  if (total <= 3) return parts.join(" + ");
  return `${parts.slice(0, 2).join(" + ")} + ${total - Math.min(2, parts.length)} more`;
}
