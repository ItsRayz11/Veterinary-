import type { Status } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { HelpTip } from "@/components/ui/help-tip";
import { StatusBadge, statusLabel, type ReviewStatus } from "@/components/ui/status-badge";

const MAP: Record<string, ReviewStatus> = {
  verified: "verified",
  expert_reviewed: "expert_reviewed",
  official_regulatory: "official_regulatory",
  manufacturer_supplied: "manufacturer_supplied",
  source_found_pending_review: "pending_review",
  needs_verification: "needs_verification",
  imported_unverified: "imported",
  deprecated: "deprecated",
};

const REVIEWED: ReviewStatus[] = ["verified", "expert_reviewed"];

/**
 * "(?)" that says how a record was checked. By the owner's decision the review state is never printed
 * on the page itself; it is one tap away and always true. Test data and withdrawn records keep a
 * visible badge, because they must not be used.
 */
export function StatusLine({
  status,
  what = "record",
  listingKind,
}: {
  status: Status;
  what?: string;
  listingKind?: string;
}) {
  const mapped: ReviewStatus = MAP[status.code] ?? "needs_verification";
  // Defence in depth for docs/CLINICAL_GOVERNANCE.md: a record flagged as an unreviewed import is never
  // described as reviewed, even if its code says otherwise. This only ever downgrades the label.
  const key: ReviewStatus = status.is_development_data
    ? "development"
    : status.is_unverified_import && REVIEWED.includes(mapped)
      ? "imported"
      : mapped;
  if (key === "development" || key === "deprecated") return <StatusBadge status={key} />;
  return (
    <HelpTip label={`About this ${what}: ${statusLabel(key)}`}>
      <StatusText state={key} status={status} what={what} listingKind={listingKind} />
    </HelpTip>
  );
}

/** What the (?) says. Exported so the tests can read it without opening the button. */
export function StatusText({
  state,
  status,
  what,
  listingKind,
}: {
  state: ReviewStatus;
  status: Status;
  what: string;
  listingKind?: string;
}) {
  const reviewed = REVIEWED.includes(state);
  return (
    <>
      <span className="font-medium">{statusLabel(state)}.</span>{" "}
      {reviewed &&
        `A reviewer checked this ${what} against its source${
          status.reviewed_at ? ` on ${formatDate(status.reviewed_at)}` : ""
        }.`}
      {state === "official_regulatory" &&
        (listingKind === "application"
          ? `This ${what} is on a regulator's list of applications for registration. It is not an approval. `
          : `This ${what} comes from a regulator's public data. `)}
      {state === "manufacturer_supplied" && `This ${what} comes from the manufacturer. `}
      {state === "imported" &&
        `This ${what} comes from a public list. A listing is not proof of registration or availability. `}
      {!reviewed && "No clinician has reviewed it. Check the product label."}
    </>
  );
}
