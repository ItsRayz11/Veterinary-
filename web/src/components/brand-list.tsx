import { StatusLine } from "@/components/status-line";
import Link from "next/link";
import type { Brand } from "@/lib/api";
import { CollapsibleRows } from "@/components/ui/collapsible-rows";

/**
 * Brands of one medicine, two lines each: the name, then maker and countries. The page header
 * already gives the listing status, so a row only speaks up when its own status differs.
 */
export function BrandList({ brands, label }: { brands: Brand[]; label: string }) {
  return (
    <CollapsibleRows count={brands.length}>
      <ul
        aria-label={label}
        className="card brand-list grid overflow-hidden sm:grid-cols-2 lg:grid-cols-3"
      >
        {brands.map((b) => (
          <li key={b.slug} className="border-b border-border px-4 py-2">
            <Link
              href={`/products/${b.slug}`}
              className="block py-1 font-medium leading-snug text-primary hover:underline"
            >
              {b.brand_name}
            </Link>
            <p className="text-sm leading-snug text-muted">
              <Link href={`/companies/${b.manufacturer.slug}`} className="hover:underline">
                {b.manufacturer.name}
              </Link>
              {b.countries.length > 0 && `\u00a0· ${b.countries.join(", ")}`}
              {b.listing_kind === "application" && " · application"}
              {b.status.is_unverified_import && (
                <>
                  {" "}
                  <StatusLine status={b.status} what="product" />
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
    </CollapsibleRows>
  );
}
