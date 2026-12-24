import Link from "next/link";
import type { CSSProperties } from "react";
import { SpeciesPhoto, speciesCredit } from "./species-photo";

interface Species {
  slug: string;
  name: string;
}

/**
 * Species as a strip of photographs: swiped on phones, an even grid from lg up. Every species is
 * included; those with a photograph come first.
 */
export function SpeciesRail({ species }: { species: Species[] }) {
  const ordered = [
    ...species.filter((s) => speciesCredit(s.slug)),
    ...species.filter((s) => !speciesCredit(s.slug)),
  ];
  return (
    <ul aria-label="Browse by species" className="rail rail-in">
      {ordered.map((s, i) => (
        <li key={s.slug} style={{ "--i": Math.min(i, 5) } as CSSProperties}>
          <Link
            href={`/species/${s.slug}`}
            className="card-link group block overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface"
          >
            <SpeciesPhoto
              slug={s.slug}
              name={s.name}
              decorative
              priority={i < 2}
              sizes="(min-width: 1024px) 180px, (min-width: 640px) 200px, 42vw"
              className="rail-photo aspect-[4/5] lg:aspect-square"
            />
            <span className="block truncate px-3 py-2.5 font-medium">{s.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
