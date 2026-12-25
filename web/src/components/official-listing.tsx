import type { Provenance } from "@/lib/api";
import { formatDate } from "@/lib/format";

/** Regulator, jurisdiction, status, source link, last check, and licence credit. */
export function ProvenanceList({ items }: { items: Provenance[] }) {
  const seen = new Set<string>();
  const rows = items.filter((p) => {
    const key = `${p.regulator}|${p.jurisdiction_code}|${p.source_url}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!rows.length) return null;
  return (
    <ul className="mt-3 space-y-3 text-sm" aria-label="Where this information comes from">
      {rows.map((p) => (
        <li key={`${p.jurisdiction_code}-${p.source_url}`} className="rounded-md bg-surface-2 p-3">
          <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-1 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="text-muted">Regulator</dt>
            <dd>{p.regulator || "Not stated"}</dd>
            <dt className="text-muted">Jurisdiction</dt>
            <dd>{p.jurisdiction}</dd>
            <dt className="text-muted">Source</dt>
            <dd className="min-w-0">
              {p.source_url ? (
                <a
                  href={p.source_url}
                  rel="noopener noreferrer nofollow"
                  className="break-words underline"
                >
                  {p.source_url.replace(/^https?:\/\//, "")}
                </a>
              ) : (
                "No public link"
              )}
            </dd>
            <dt className="text-muted">Last checked</dt>
            <dd>{p.last_checked_at ? formatDate(p.last_checked_at) : "Not yet checked"}</dd>
          </dl>
          {p.attribution && (
            <p className="mt-2 text-xs text-muted">
              {p.attribution}
              {p.licence_url && (
                <>
                  {" "}
                  <a href={p.licence_url} rel="noopener noreferrer" className="underline">
                    Licence
                  </a>
                </>
              )}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
