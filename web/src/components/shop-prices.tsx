import Link from "next/link";
import { HelpTip } from "@/components/ui/help-tip";
import { WideTable } from "@/components/ui/wide-table";
import type { Prices, ShopPriceRow } from "@/lib/api";

// The column heading names the currency, so a phone has room for every currency.
const money = (value: string | undefined) =>
  value === undefined
    ? "No rate"
    : Number(value).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

/** Prices online shops publish, in each display currency, with a link to the listing. */
export function ShopPrices({ prices, generic }: { prices: Prices; generic: string }) {
  const { shops = [], similar = [], display_currencies: codes = [], rates } = prices;
  if (!shops.length && !similar.length) return null;

  const table = (rows: ShopPriceRow[], caption: string, brand: boolean) => (
    <WideTable
      caption={caption}
      columns={[brand ? "Brand" : "Shop", ...codes]}
      rows={rows.map((r) => [
        <span key="who" className="block min-w-24">
          {brand && (
            <Link href={`/products/${r.product}`} prefetch={false} className="block underline">
              {r.brand}
            </Link>
          )}
          <a
            href={r.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={brand ? "text-xs font-normal text-muted underline" : "underline"}
          >
            {r.shop} ({r.country})
          </a>
          {!brand && <span className="block text-xs font-normal text-muted">{r.title}</span>}
          <span className="block text-xs font-normal text-muted">
            {!r.in_stock && "Sold out. "}Seen {r.seen_on}
          </span>
        </span>,
        ...codes.map((c) => (
          <span key={c} className="whitespace-nowrap">
            {r.currency !== c && r.converted[c] !== undefined && "≈ "}
            {money(r.converted[c])}
          </span>
        )),
      ])}
    />
  );

  return (
    <div className="space-y-4">
      {shops.length > 0 && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-1 text-sm font-medium">
            Online shops
            <HelpTip label="About these prices">
              The lowest price each shop lists for this product, so it can be for the smallest pack.
              The shop&apos;s own page has the current price. ≈ marks a converted amount.
            </HelpTip>
          </h3>
          {table(shops, "Prices in online shops", false)}
        </div>
      )}
      {similar.length > 0 && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-1 text-sm font-medium">
            Prices of other brands of {generic}
            <HelpTip label="About other brands">
              Strength, form and pack size can differ, so compare the labels before the prices.
            </HelpTip>
          </h3>
          {table(similar, `Prices of other brands of ${generic}`, true)}
        </div>
      )}
      {rates && (
        <p className="text-xs text-muted">
          Converted at rates of {rates.as_of.slice(0, 10)}.{" "}
          <a href={rates.url} target="_blank" rel="noopener noreferrer" className="underline">
            Rates By {rates.name}
          </a>
        </p>
      )}
    </div>
  );
}
