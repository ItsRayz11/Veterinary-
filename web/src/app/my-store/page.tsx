import type { Metadata } from "next";
import { StoreManager } from "@/components/store-manager";
import { HelpTip } from "@/components/ui/help-tip";

export const metadata: Metadata = {
  title: "My store",
  description: "Keep your store's stock, prices and expiry dates.",
  robots: { index: false },
};

export default function MyStorePage() {
  return (
    <div className="space-y-4">
      <h1 className="text-[30px] sm:text-[40px]">
        My store{" "}
        <HelpTip label="What visitors see">
          Your quantities, low levels and expiry dates are private to you and the VetSphere team. If
          you choose to share, visitors see your store, the medicines you have in stock and their
          prices.
        </HelpTip>
      </h1>
      <StoreManager />
    </div>
  );
}
