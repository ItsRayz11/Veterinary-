import { DoseView, metadata } from "./dose-view";

export { metadata };

// Static. Links with presets (?dose=…) go to ./preset through a rewrite in next.config.ts.
export default function Page() {
  return <DoseView sp={{}} />;
}
