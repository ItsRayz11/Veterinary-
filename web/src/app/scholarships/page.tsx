import type { Metadata } from "next";
import { ListingIndex } from "@/components/listings/listing-index";
import { apiGet } from "@/lib/api";
import type { Listing } from "@/lib/listings";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Scholarships",
  alternates: { canonical: "/scholarships" },
};

export default async function Page() {
  const items = await apiGet<Listing[]>("/listings/scholarships/");
  return <ListingIndex kind="scholarships" items={items} />;
}
