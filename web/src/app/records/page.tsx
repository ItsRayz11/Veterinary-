import type { Metadata } from "next";
import { RecordsList } from "@/components/records-list";
import { HelpTip } from "@/components/ui/help-tip";

export const metadata: Metadata = {
  title: "My records",
  description: "Your saved calculations, notes and reminders.",
  robots: { index: false },
};

export default function RecordsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-[30px] sm:text-[40px]">
        My records{" "}
        <HelpTip label="About my records">
          Only you can see these when you are signed in. Use a tag number or the animal&apos;s name;
          leave out owners&apos; personal details.
        </HelpTip>
      </h1>
      <RecordsList />
    </div>
  );
}
