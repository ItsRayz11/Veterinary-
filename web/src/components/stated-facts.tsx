import { HelpTip } from "@/components/ui/help-tip";
import type { Stated } from "@/lib/stated";

/** Composition, form and target species in the register's own words. */
export function StatedFacts({ stated }: { stated: Stated }) {
  return (
    <div className="card p-4 text-sm">
      <h3 className="flex items-center gap-1 font-medium">
        As stated by the source
        <HelpTip label="About these details">
          Copied from the regulator&apos;s record without changes. Check strengths and pack sizes on
          the product label.
        </HelpTip>
      </h3>
      <dl className="mt-3 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-2 [overflow-wrap:anywhere] sm:grid-cols-[12rem_minmax(0,1fr)]">
        {stated.composition.length > 0 && (
          <>
            <dt className="text-muted">Composition</dt>
            <dd>
              {stated.composition.map((x, i) => (
                <span key={i} className="block">
                  {x}
                </span>
              ))}
            </dd>
          </>
        )}
        {stated.facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        {stated.spc && (
          <>
            <dt className="text-muted">Official document</dt>
            <dd>
              <a
                href={stated.spc}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="underline"
              >
                Summary of product characteristics (PDF)
              </a>
            </dd>
          </>
        )}
      </dl>
    </div>
  );
}
