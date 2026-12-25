import { HelpTip } from "@/components/ui/help-tip";
import { WideTable } from "@/components/ui/wide-table";
import type { ProductDetail } from "@/lib/api";
import { compositionRows, type Stated } from "@/lib/stated";

const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

/**
 * What is in the product and how it is sold: one table each, read across. Checked ingredient rows
 * are used when the record has them, otherwise the register's own wording; never both.
 */
export function Composition({
  product: p,
  stated,
}: {
  product: Pick<ProductDetail, "ingredients" | "packs">;
  stated: Stated;
}) {
  const fromSource = p.ingredients.length === 0;
  const { basis, rows } = fromSource
    ? compositionRows(stated.composition)
    : {
        basis: "",
        rows: p.ingredients.map((i) => ({
          name: i.name,
          strength: `${i.strength} ${i.unit}${
            i.per ? ` per ${i.per_value === "1" ? "" : `${i.per_value} `}${i.per}` : ""
          }`,
        })),
      };
  const hasStrength = rows.some((r) => r.strength);

  const forms = unique(p.packs.map((k) => k.form));
  const presentation: [string, string][] = [
    ...(forms.length ? [["Form", forms.join(", ")] as [string, string]] : []),
    ...stated.facts.filter(([label]) => !(label === "Form" && forms.length)),
    ...(p.packs.length
      ? [["Pack sizes", unique(p.packs.map((k) => `${k.size} ${k.unit}`)).join(", ")]]
      : []),
  ] as [string, string][];

  return (
    <div className="space-y-4">
      {rows.length > 0 && (
        <div className="space-y-2">
          {(basis || fromSource) && (
            <p className="flex items-center gap-1 text-sm text-muted">
              {basis || "Active ingredients"}
              {fromSource && (
                <HelpTip label="About this composition">
                  Copied from the regulator&apos;s record without changes. Check strengths and pack
                  sizes on the product label.
                </HelpTip>
              )}
            </p>
          )}
          <WideTable
            caption="Composition"
            columns={hasStrength ? ["Ingredient", "Strength"] : ["Ingredient"]}
            rows={rows.map((r) => (hasStrength ? [r.name, r.strength || "Not stated"] : [r.name]))}
          />
        </div>
      )}
      {presentation.length > 0 && (
        <WideTable
          caption="Form and presentation"
          columns={presentation.map(([label]) => label)}
          rows={[presentation.map(([, value]) => value)]}
        />
      )}
    </div>
  );
}
