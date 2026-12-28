import type { Metadata } from "next";
import { RecentList, SavedList } from "@/components/saved-list";
import { HelpTip } from "@/components/ui/help-tip";
import { Breadcrumbs } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Saved medicines", robots: { index: false } };

export default function SavedPage() {
  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Saved medicines" }]} />
      <div className="flex items-center gap-2">
        <h1 className="text-[32px] sm:text-[40px]">Saved medicines</h1>
        <HelpTip label="About saved medicines">
          The list, your notes and the recently viewed medicines are kept in this browser only, so
          they do not follow you to another device. Saved pages also open without a connection. What
          you then see is the copy from your last visit, so open a page again when you are online to
          update it.
        </HelpTip>
      </div>
      <SavedList />
      <RecentList />
    </div>
  );
}
