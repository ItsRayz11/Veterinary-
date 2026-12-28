import Link from "next/link";
import { HelpTip } from "@/components/ui/help-tip";
import type { Alternatives } from "@/lib/api";

/** Other brands of the same generic, three short lines each at most. */
export function AlternativeBrands({
  data,
  generic,
  genericName,
}: {
  data: Alternatives;
  generic: string;
  genericName: string;
}) {
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1 text-sm text-muted">
        Other brands of {genericName}
        <HelpTip label="About alternative brands">
          These contain the same generic. Strength, form, target species and withdrawal period can
          differ, so read the label before changing from one brand to another.
        </HelpTip>
      </p>
      <ul
        aria-label={`Other brands of ${genericName}`}
        className="card brand-list grid overflow-hidden sm:grid-cols-2 lg:grid-cols-3"
      >
        {data.items.map((b) => (
          <li key={b.slug} className="border-b border-border px-4 py-2">
            <Link
              href={`/products/${b.slug}`}
              prefetch={false}
              className="block break-words py-1 font-medium leading-snug text-primary hover:underline"
            >
              {b.brand_name}
            </Link>
            <p className="text-sm leading-snug text-muted">
              {[
                b.manufacturer,
                b.countries.join(", "),
                b.listing_kind === "application" && "application",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {b.packs.length > 0 && (
              <p className="truncate text-sm leading-snug text-muted">
                {b.packs[0]}
                {b.packs.length > 1 && ` and ${b.packs.length - 1} more`}
              </p>
            )}
          </li>
        ))}
      </ul>
      {data.total > data.items.length && (
        <Link
          href={`/drugs/${generic}#brands`}
          className="inline-flex min-h-11 items-center text-sm text-primary underline"
        >
          All {(data.total + 1).toLocaleString("en-US")} brands of {genericName}
        </Link>
      )}
    </div>
  );
}
