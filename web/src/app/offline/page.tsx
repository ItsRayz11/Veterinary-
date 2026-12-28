import type { Metadata } from "next";
import Link from "next/link";
import { SavedList } from "@/components/saved-list";

export const metadata: Metadata = { title: "Offline", robots: { index: false } };

export default function OfflinePage() {
  return (
    <div className="mx-auto max-w-md space-y-3 pt-8">
      <h1 className="text-[30px] sm:text-[40px]">You are offline</h1>
      <p className="text-sm text-muted">
        This page is not on your device. Your saved medicines, medicine pages you opened recently
        and the calculators work without a connection.
      </p>
      <p className="text-sm">
        <Link className="text-primary underline" href="/calculators">
          Open the calculators
        </Link>
      </p>
      <SavedList quiet />
    </div>
  );
}
