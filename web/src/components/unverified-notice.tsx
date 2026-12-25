import type { Status } from "@/lib/api";
import { HelpTip } from "@/components/ui/help-tip";

/** "(?)" beside the status of a record imported from a public list and not yet reviewed. */
export function UnverifiedNotice({ status, what }: { status: Status; what: string }) {
  if (!status.is_unverified_import) return null;
  return (
    <HelpTip label={`About this ${what} record`}>
      This {what} comes from a public regulator list and has not been checked by a reviewer. A
      listing is not proof of registration or availability; check the product label.
    </HelpTip>
  );
}
