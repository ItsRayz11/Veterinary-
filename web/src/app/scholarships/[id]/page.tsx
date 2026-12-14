import type { Metadata } from "next";
import { ListingDetail } from "@/components/listings/listing-detail";
import { apiGet } from "@/lib/api";
import type { Listing } from "@/lib/listings";

// Built on first visit, then cached and rebuilt at most hourly (on-demand ISR, docs/HOSTING.md).
export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: PageProps<"/scholarships/[id]">): Promise<Metadata> {
  const { id } = await params;
  const item = await apiGet<Listing>(`/listings/scholarships/${id}/`);
  return { title: item.title, alternates: { canonical: `/scholarships/${item.id}` } };
}

export default async function Page({ params }: PageProps<"/scholarships/[id]">) {
  const { id } = await params;
  const item = await apiGet<Listing>(`/listings/scholarships/${id}/`);
  return <ListingDetail kind="scholarships" item={item} />;
}
