import { apiList } from "@/lib/api";

export interface IndicationRow {
  name: string;
  slug: string;
  generic_count: number;
}

/**
 * Conditions that have a published dose. The website can be built minutes before the API that
 * serves this list is updated: that must not fail the build, and the page refills within the hour.
 */
export async function indicationList(): Promise<IndicationRow[]> {
  try {
    return await apiList<IndicationRow>("/indications/");
  } catch (e) {
    if (process.env.NEXT_PHASE === "phase-production-build") return [];
    throw e;
  }
}
