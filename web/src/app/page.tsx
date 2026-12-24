import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { DilutionDemo } from "@/components/dilution-demo";
import { SearchBox } from "@/components/search-box";
import { Flag } from "@/components/ui/flag";
import { CategoryIcon, type CategoryName } from "@/components/ui/icons";
import { SpeciesRail } from "@/components/ui/species-rail";
import { SectionHeader } from "@/components/ui/visual";
import { apiList } from "@/lib/api";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

interface SpeciesRow {
  slug: string;
  name: string;
  parent: string | null;
}

interface CountryRow {
  iso2: string;
  name: string;
  registrations?: number;
}

interface ClassRow {
  slug: string;
  name: string;
  parent: string | null;
  generic_count: number;
}

interface Entry {
  href: string;
  title: string;
  desc: string;
  category: CategoryName;
}

const TOOLS: Entry[] = [
  {
    href: "/calculators/dose-calculator",
    title: "Dose calculator",
    desc: "Dose rate and body weight to total mg and mL",
    category: "calculators",
  },
  {
    href: "/interactions",
    title: "Interaction checker",
    desc: "Reviewed drug-drug interactions",
    category: "interactions",
  },
  {
    href: "/ask",
    title: "Ask the reference",
    desc: "Answers from reviewed records, with citations",
    category: "ask",
  },
  {
    href: "/calculators",
    title: "All calculators",
    desc: "Fluids, infusion, CRI, flock water dose, withdrawal date",
    category: "calculators",
  },
];

/** Drug classes shown before the "All drug classes" link. */
const TOP_CLASSES = 6;

const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

function EntryRow({ href, title, desc, category }: Entry) {
  return (
    <Link
      href={href}
      className="group flex h-full items-center gap-4 px-4 py-4 transition-colors hover:bg-surface-2 active:bg-surface-2 sm:px-5"
    >
      <span className="icon-chip size-10 rounded-[var(--radius-md)]" aria-hidden="true">
        <CategoryIcon category={category} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted">{desc}</span>
      </span>
      <ArrowRight
        size={16}
        aria-hidden="true"
        className="shrink-0 text-muted transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:text-primary"
      />
    </Link>
  );
}

function EntryList({ entries }: { entries: Entry[] }) {
  return (
    <ul className="card flex flex-col divide-y divide-border overflow-hidden">
      {entries.map((e) => (
        <li key={e.href} className="flex-1">
          <EntryRow {...e} />
        </li>
      ))}
    </ul>
  );
}

function Legend({ reviewed, children }: { reviewed: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={`review-mark ${reviewed ? "text-ok" : "text-warn"}`}
        data-reviewed={reviewed}
        aria-hidden="true"
      />
      {children}
    </span>
  );
}

export default async function Home() {
  const [species, countries, classes, books, universities, jobs, scholarships] = await Promise.all([
    apiList<SpeciesRow>("/species/"),
    apiList<CountryRow>("/countries/"),
    apiList<ClassRow>("/drug-classes/"),
    apiList<unknown>("/study/books/"),
    apiList<unknown>("/universities/"),
    apiList<unknown>("/listings/jobs/"),
    apiList<unknown>("/listings/scholarships/"),
  ]);
  const topSpecies = species.filter((s) => !s.parent);
  const topClasses = classes
    .filter((c) => !c.parent && c.generic_count > 0)
    .sort((a, b) => b.generic_count - a.generic_count)
    .slice(0, TOP_CLASSES);
  const live = countries.filter((c) => (c.registrations ?? 0) > 0);
  const upcoming = countries.filter((c) => !c.registrations);

  // A section is offered from here only once it has something in it; all stay in the menu.
  const learn: Entry[] = [
    {
      href: "/study",
      title: "Study",
      desc: books.length
        ? "Free textbooks and practice calculators"
        : "Practice calculators and revision tools",
      category: "study",
    },
    ...(universities.length
      ? [
          {
            href: "/universities",
            title: "Universities",
            desc: "Veterinary schools by country",
            category: "universities" as const,
          },
        ]
      : []),
    ...(jobs.length
      ? [
          {
            href: "/jobs",
            title: "Jobs",
            desc: "Openings for vets, with the original notice",
            category: "jobs" as const,
          },
        ]
      : []),
    ...(scholarships.length
      ? [
          {
            href: "/scholarships",
            title: "Scholarships",
            desc: "Funding for veterinary study",
            category: "scholarships" as const,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-14 sm:space-y-20">
      <section aria-labelledby="hero-h" className="space-y-7 sm:space-y-10 sm:pt-6">
        <div className="rise relative z-10 grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end lg:gap-x-14">
          <h1 id="hero-h" className="text-[40px] sm:text-[56px] lg:text-[72px]">
            Veterinary drug reference
          </h1>
          <div className="max-w-xl space-y-4">
            <p className="text-text-2 sm:text-lg sm:leading-8">
              Generics, brands and makers by country, with the source of every clinical statement.
            </p>
            <SearchBox />
            <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
              <Legend reviewed>Clinically reviewed</Legend>
              <Legend reviewed={false}>Not yet reviewed</Legend>
            </p>
          </div>
        </div>
        {topSpecies.length > 0 && <SpeciesRail species={topSpecies} />}
      </section>

      <section aria-labelledby="tools-h">
        <SectionHeader id="tools-h" title="Clinical tools" />
        <div className="grid gap-3 lg:grid-cols-2">
          <DilutionDemo />
          <EntryList entries={TOOLS} />
        </div>
      </section>

      {topClasses.length > 0 && (
        <section aria-labelledby="classes-h">
          <SectionHeader
            id="classes-h"
            title="Drug classes"
            action={{ href: "/classes", label: "All classes" }}
          />
          <ul className="grid gap-x-10 sm:grid-cols-2">
            {topClasses.map((c) => (
              <li key={c.slug} className="border-b border-border">
                <Link
                  href={`/classes/${c.slug}`}
                  className="group block space-y-2.5 pb-4 pt-3.5 active:bg-surface-2"
                >
                  <span className="flex items-baseline justify-between gap-4">
                    <span className="min-w-0 font-medium group-hover:text-primary">{c.name}</span>
                    <span className="tabular shrink-0 text-sm text-muted">
                      {count(c.generic_count, "generic")}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="bar"
                    style={
                      { "--share": c.generic_count / topClasses[0].generic_count } as CSSProperties
                    }
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {countries.length > 0 && (
        <section aria-labelledby="countries-h" className="settle">
          <SectionHeader
            id="countries-h"
            title="Country catalogues"
            action={{ href: "/countries", label: "All countries" }}
          />
          {live.length > 0 && (
            <ul className="grid gap-3 sm:grid-cols-2">
              {live.map((c) => (
                <li key={c.iso2} className="only:sm:col-span-2">
                  <Link
                    href={`/countries/${c.iso2}`}
                    className="card card-link group flex items-center gap-4 p-4 sm:p-5"
                  >
                    <Flag iso2={c.iso2} className="h-8 w-12 shrink-0 rounded-[3px]" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{c.name}</span>
                      <span className="tabular block text-sm text-muted">
                        {count(c.registrations ?? 0, "registration")}
                      </span>
                    </span>
                    <ArrowRight
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {upcoming.length > 0 && (
            <div className={live.length ? "mt-5" : ""}>
              <h3 className="text-sm text-muted">Product lists in preparation</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {upcoming.map((c) => (
                  <li key={c.iso2}>
                    <Link
                      href={`/countries/${c.iso2}`}
                      className="neo inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-md)] px-3 text-sm"
                    >
                      <Flag iso2={c.iso2} className="h-3.5 w-5 shrink-0 rounded-[2px]" />
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="learn-h" className="settle">
        <SectionHeader
          id="learn-h"
          title={learn.length > 1 ? "Study and careers" : "For students"}
        />
        <EntryList entries={learn} />
      </section>
    </div>
  );
}
