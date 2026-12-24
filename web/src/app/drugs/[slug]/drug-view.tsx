import type { Metadata } from "next";
import Link from "next/link";
import { apiGet, type GenericDetail } from "@/lib/api";
import { formatDoseRange, formatDuration, formatFrequency } from "@/lib/format";
import { JsonLd } from "@/components/json-ld";
import { SITE_URL } from "@/lib/site";
import { SourcesList } from "@/components/sources-list";
import { StatusLine } from "@/components/status-line";
import { UnverifiedNotice } from "@/components/unverified-notice";
import { IconChip } from "@/components/ui/icons";
import { MetadataBadge, RelatedResources } from "@/components/ui/visual";
import {
  Alert,
  Breadcrumbs,
  DataTable,
  EmptyState,
  Section,
  SectionNav,
  td,
  th,
} from "@/components/ui/primitives";

const KIND: Record<string, string> = {
  contraindication: "Contraindications",
  precaution: "Precautions",
  adverse_effect: "Adverse effects",
  toxicity: "Toxicity",
  warning: "Warnings",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const g = await apiGet<GenericDetail>(`/generics/${slug}/`);
  return {
    title: g.name,
    // Describes only what the page really has, so search snippets never promise missing doses.
    description: `${g.name}: ${new Intl.ListFormat("en", { type: "conjunction" }).format(
      [
        g.doses.length > 0 && "species doses",
        g.notes.some((n) => n.kind in KIND) && "safety notes",
        `${g.brands.length} ${g.brands.length === 1 ? "brand" : "brands"}`,
        "sources",
      ].filter((p): p is string => Boolean(p)),
    )}.`,
    alternates: { canonical: `/drugs/${g.slug}` },
    robots: { index: g.status.indexable ?? !g.status.is_unverified_import },
  };
}

/** The drug page body. `sp` holds the ?country / ?species filters; empty on the cached page. */
export async function DrugView({
  slug,
  sp,
}: {
  slug: string;
  sp: Record<string, string | string[] | undefined>;
}) {
  const country = typeof sp.country === "string" ? sp.country : "";
  const species = typeof sp.species === "string" ? sp.species : "";
  const qs = new URLSearchParams();
  if (country) qs.set("country", country);
  if (species) qs.set("species", species);
  const [g, countries] = await Promise.all([
    apiGet<GenericDetail>(`/generics/${slug}/${qs.size ? `?${qs}` : ""}`),
    apiGet<{ iso2: string; name: string }[]>("/countries/"),
  ]);

  const speciesInDoses = [...new Map(g.doses.map((d) => [d.species, d.species_name])).entries()];
  const notesByKind = Object.entries(KIND)
    .map(([kind, label]) => ({ label, items: g.notes.filter((n) => n.kind === kind) }))
    .filter((k) => k.items.length);

  const indexable =
    (g.status.indexable ?? !g.status.is_unverified_import) && !g.status.is_development_data;

  // Sections without reviewed content are left out and named once in a single note, instead of
  // one empty box each. Dosing stays when a species filter is on, so the filter can be cleared.
  const hasOverview = Boolean(g.description || g.mechanism);
  const hasDosing = g.doses.length > 0 || Boolean(species);
  const hasSafety = notesByKind.length > 0;
  const missing = [
    !hasOverview && "overview",
    !hasDosing && "dosing",
    !hasSafety && "safety",
  ].filter((m): m is string => Boolean(m));

  return (
    <div className="space-y-6">
      {indexable && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "Drug",
            name: g.name,
            url: `${SITE_URL}/drugs/${g.slug}`,
            ...(g.synonyms.length ? { alternateName: g.synonyms } : {}),
          }}
        />
      )}
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Drugs" }, { label: g.name }]} />
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <IconChip category="medicines" size="lg" />
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{g.name}</h1>
        </div>
        {g.drug_class && (
          <div>
            <MetadataBadge tone="teal">{g.drug_class}</MetadataBadge>
          </div>
        )}
        <p className="text-sm text-muted">
          {[g.drug_class, g.ingredients.length > 1 ? g.ingredients.join(" + ") : null]
            .filter(Boolean)
            .join(" · ") || "Generic medicine"}
          {g.synonyms.length > 0 && ` · Also: ${g.synonyms.join(", ")}`}
        </p>
        <StatusLine status={g.status} />
      </header>
      <RelatedResources
        items={[
          {
            href: "/calculators/dose-calculator",
            label: "Dose calculator",
            category: "calculators",
          },
          { href: "/interactions", label: "Interaction checker", category: "interactions" },
          { href: "/classes", label: "Drug classes", category: "classes" },
        ]}
      />
      <UnverifiedNotice status={g.status} what="medicine" />
      <Alert tone="warn" title="Reference only">
        {g.disclaimer}
      </Alert>
      <SectionNav
        items={[
          hasOverview && { id: "overview", label: "Overview" },
          hasDosing && { id: "dosing", label: "Dosing" },
          hasSafety && { id: "safety", label: "Safety" },
          { id: "brands", label: `Brands (${g.brands.length})` },
          { id: "sources", label: "Sources" },
        ].filter((i): i is { id: string; label: string } => Boolean(i))}
      />

      {hasOverview && (
        <Section id="overview" title="Overview" category="reference">
          <div className="space-y-2 text-sm">
            {g.description && <p>{g.description}</p>}
            {g.mechanism && (
              <p>
                <span className="font-medium">Mechanism: </span>
                {g.mechanism}
              </p>
            )}
          </div>
        </Section>
      )}

      {hasDosing && (
        <Section id="dosing" title="Dosing by species" category="calculators">
          {(speciesInDoses.length > 0 || species) && (
            <p className="mb-2 flex flex-wrap gap-2 text-sm">
              <Link
                href={`/drugs/${g.slug}`}
                className={species ? "text-primary underline" : "font-medium"}
              >
                All species
              </Link>
              {speciesInDoses.map(([s, name]) => (
                <Link
                  key={s}
                  href={`/drugs/${g.slug}?species=${s}`}
                  className={species === s ? "font-medium" : "text-primary underline"}
                >
                  {name}
                </Link>
              ))}
            </p>
          )}
          {g.doses.length ? (
            <DataTable caption={`Reference doses for ${g.name}`}>
              <thead>
                <tr>
                  {[
                    "Species",
                    "Indication",
                    "Route",
                    "Dose",
                    "Frequency",
                    "Duration",
                    "Status",
                    "",
                  ].map((h, i) => (
                    <th key={`${h}-${i}`} scope="col" className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.doses.map((d) => (
                  <tr key={d.id}>
                    <th scope="row" className={`${td} font-medium`}>
                      {d.species_name}
                    </th>
                    <td className={td}>{d.indication ?? "–"}</td>
                    <td className={td}>{d.route}</td>
                    <td className={td}>
                      {formatDoseRange(d)}
                      {d.max_single_dose && (
                        <span className="block text-xs text-muted">
                          max {d.max_single_dose} {d.max_single_dose_unit}
                        </span>
                      )}
                    </td>
                    <td className={td}>{formatFrequency(d.interval_hours)}</td>
                    <td className={td}>{formatDuration(d)}</td>
                    <td className={td}>
                      <StatusLine status={d.status} />
                      {d.sources.length > 0 && (
                        <span className="block text-xs text-muted">
                          {d.sources.map((s) => s.title).join("; ")}
                        </span>
                      )}
                    </td>
                    <td className={td}>
                      {d.calculator_ready && (
                        <Link
                          className="whitespace-nowrap text-primary underline"
                          href={`/calculators/dose-calculator?${new URLSearchParams({
                            dose: d.dose_min,
                            dose_max: d.dose_max,
                            label: `${g.name}, ${d.species_name}, ${d.route}`,
                          })}`}
                        >
                          Calculate
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <EmptyState title="No reviewed doses for this species yet.">
              Doses appear here only after they have a source and have been reviewed.
            </EmptyState>
          )}
        </Section>
      )}

      {hasSafety && (
        <Section id="safety" title="Safety" category="diseases">
          <div className="space-y-4">
            {notesByKind.map((k) => (
              <div key={k.label}>
                <h3 className="text-sm font-medium">{k.label}</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                  {k.items.map((n) => (
                    <li key={n.id}>
                      {n.text} <StatusLine status={n.status} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>
      )}

      {missing.length > 0 && (
        <EmptyState
          title={`Not reviewed yet: ${new Intl.ListFormat("en", { type: "conjunction" }).format(missing)}`}
        >
          Clinical details appear here only after they have a source and a reviewer has checked
          them. Until then, follow the product label. Each brand below lists its country
          registrations and sources.
        </EmptyState>
      )}

      <Section id="brands" title={`Brands (${g.brands.length})`} category="companies">
        <p className="mb-2 flex flex-wrap gap-2 text-sm">
          <Link
            href={`/drugs/${g.slug}`}
            className={country ? "text-primary underline" : "font-medium"}
          >
            All countries
          </Link>
          {countries.map((c) => (
            <Link
              key={c.iso2}
              href={`/drugs/${g.slug}?country=${c.iso2}`}
              className={country === c.iso2 ? "font-medium" : "text-primary underline"}
            >
              {c.name}
            </Link>
          ))}
        </p>
        {g.brands.length ? (
          <DataTable caption={`Brands containing ${g.name}`}>
            <thead>
              <tr>
                {["Brand", "Manufacturer", "Countries", "Status"].map((h) => (
                  <th key={h} scope="col" className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {g.brands.map((b) => (
                <tr key={b.slug}>
                  <th scope="row" className={td}>
                    <Link href={`/products/${b.slug}`} className="text-primary underline">
                      {b.brand_name}
                    </Link>
                  </th>
                  <td className={td}>
                    <Link href={`/companies/${b.manufacturer.slug}`} className="underline">
                      {b.manufacturer.name}
                    </Link>
                  </td>
                  <td className={td}>{b.countries.join(", ") || "–"}</td>
                  <td className={td}>
                    <StatusLine status={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <EmptyState title="No brands listed for this selection" />
        )}
      </Section>

      <Section id="sources" title="Sources" category="regulatory">
        <SourcesList sources={g.sources} />
      </Section>
    </div>
  );
}
