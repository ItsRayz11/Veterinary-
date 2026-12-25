import type { Metadata } from "next";
import Link from "next/link";
import { StoreFinder } from "@/components/store-finder";
import { HelpTip } from "@/components/ui/help-tip";
import { Breadcrumbs } from "@/components/ui/primitives";

// Static: the search runs in the browser, so crawlers never wake the API here.
export const metadata: Metadata = {
  title: "Find a medicine near you",
  description:
    "Search local veterinary stores by medicine and city: who has it, the store's price and how to reach them.",
  alternates: { canonical: "/stores" },
};

export default function StoresPage() {
  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Find a medicine" }]} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[30px] sm:text-[40px]">
          Find a medicine{" "}
          <HelpTip label="About this list">
            Stores enter their own stock and prices. VetSphere checks each store before listing it,
            but not every product or price. Items not counted in the last 14 days are left out. Call
            before you travel.
          </HelpTip>
        </h1>
        <Link
          href="/my-store"
          className="neo inline-flex min-h-11 items-center rounded-[var(--radius-md)] px-4 text-sm font-medium text-primary"
        >
          My store
        </Link>
      </div>
      <StoreFinder />
    </div>
  );
}
