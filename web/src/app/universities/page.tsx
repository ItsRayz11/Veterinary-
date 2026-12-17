import { UniversitiesView, metadata } from "./universities-view";

export { metadata };

// Cached (ISR). ?country= addresses go to ./by-country through a rewrite in next.config.ts.
export const revalidate = 3600;

export default function UniversitiesIndex() {
  return <UniversitiesView sp={{}} />;
}
