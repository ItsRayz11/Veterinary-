import { PageTitle } from "@/components/ui/visual";
import type { Metadata } from "next";
import { AskAssistant } from "@/components/ask-assistant";

export const metadata: Metadata = { title: "Ask the reference", robots: { index: false } };

export default function AskPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageTitle
        category="ask"
        helpLabel="How answers are made"
        help="Answers come only from VetSphere's reviewed records and link to them. An answer with a number that is not in those records is not shown."
      >
        Ask the reference
      </PageTitle>
      <AskAssistant />
    </div>
  );
}
