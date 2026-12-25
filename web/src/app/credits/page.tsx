import type { Metadata } from "next";
import { apiGetAll, isOutage, type UniversityBrief } from "@/lib/api";
import credits from "@/lib/image-credits.json";
import { CLASS_PHOTOS } from "@/components/ui/class-photo";
import { Breadcrumbs, DataTable, PageHeader, Section, td } from "@/components/ui/primitives";

// Cached and rebuilt at most hourly: crawlers and visitors are served the saved page, so
// they never wake the API or use function CPU (docs/HOSTING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Image and data credits",
  description:
    "Sources and licences for the photographs, flags, maps, icons and text used on VetSphere.",
  alternates: { canonical: "/credits" },
};

interface SpeciesCredit {
  file: string;
  source_article: string;
  page: string;
  credit: string;
  license: string;
  license_url: string;
}

const ext = { rel: "noopener noreferrer", target: "_blank" } as const;

export default async function CreditsPage() {
  const species = Object.entries((credits as { species: Record<string, SpeciesCredit> }).species);
  let unis: UniversityBrief[] = [];
  try {
    unis = (await apiGetAll<UniversityBrief>("/universities/")).filter((u) => u.image);
  } catch (e) {
    // An outage keeps the last good cached page (throwing stops an empty one replacing it);
    // any other API error just leaves the university photos out.
    if (isOutage(e)) throw e;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Credits" }]} />
      <PageHeader
        title="Image and data credits"
        lead="Every photograph, flag, map and block of text from another source is listed here with its licence."
      />

      <Section id="general" title="Flags, maps, icons and text">
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>
            Flags:{" "}
            <a className="underline" href="https://github.com/lipis/flag-icons" {...ext}>
              flag-icons
            </a>{" "}
            by Panayiotis Lipiridis and contributors, MIT licence.
          </li>
          <li>
            Country outlines: drawn from{" "}
            <a className="underline" href="https://www.naturalearthdata.com/" {...ext}>
              Natural Earth
            </a>{" "}
            1:50m boundaries via the world-atlas package, public domain. Outlines are for
            orientation and do not express a position on any boundary.
          </li>
          <li>
            Icons:{" "}
            <a className="underline" href="https://lucide.dev/" {...ext}>
              Lucide
            </a>
            , ISC licence.
          </li>
          <li>
            University summaries, websites and coordinates:{" "}
            <a className="underline" href="https://www.wikipedia.org/" {...ext}>
              Wikipedia
            </a>{" "}
            text under{" "}
            <a
              className="underline"
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              {...ext}
            >
              CC BY-SA 4.0
            </a>
            , and{" "}
            <a className="underline" href="https://www.wikidata.org/" {...ext}>
              Wikidata
            </a>{" "}
            (CC0).
          </li>
          <li>
            Pack pictures on product pages: the official label at{" "}
            <a className="underline" href="https://dailymed.nlm.nih.gov/" {...ext}>
              DailyMed
            </a>
            , US National Library of Medicine, supplied by each manufacturer and shown from there.
          </li>
          <li>
            Exchange rates:{" "}
            <a className="underline" href="https://www.exchangerate-api.com" {...ext}>
              Exchange Rate API
            </a>
            .
          </li>
        </ul>
      </Section>

      <Section id="species" title="Species photographs">
        <DataTable
          caption="Species photographs, authors and licences"
          columns={["Species", "Author", "Licence", "Source"]}
        >
          <tbody>
            {species.map(([slug, c]) => (
              <tr key={slug}>
                <td className={`${td} capitalize`}>{slug}</td>
                <td className={td}>{c.credit}</td>
                <td className={td}>
                  {c.license_url ? (
                    <a className="underline" href={c.license_url} {...ext}>
                      {c.license}
                    </a>
                  ) : (
                    c.license
                  )}
                </td>
                <td className={td}>
                  <a className="underline" href={c.page} {...ext}>
                    Wikimedia Commons
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </Section>

      <Section id="classes" title="Drug class photographs">
        <DataTable
          caption="Drug class photographs, authors and licences"
          columns={["Shows", "Author", "Licence", "Source"]}
        >
          <tbody>
            {Object.entries(CLASS_PHOTOS).map(([slug, c]) => (
              <tr key={slug}>
                <td className={td}>{c.alt}</td>
                <td className={td}>{c.credit}</td>
                <td className={td}>
                  {c.license_url ? (
                    <a className="underline" href={c.license_url} {...ext}>
                      {c.license}
                    </a>
                  ) : (
                    c.license
                  )}
                </td>
                <td className={td}>
                  <a className="underline" href={c.page} {...ext}>
                    {new URL(c.page).hostname.replace(/^www\./, "")}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </Section>

      {unis.length > 0 && (
        <Section id="universities" title="University images">
          <DataTable
            caption="University images, authors and licences"
            columns={["University", "Author", "Licence", "Source"]}
          >
            <tbody>
              {unis.map((u) => (
                <tr key={u.slug}>
                  <td className={td}>{u.name}</td>
                  <td className={td}>{u.image!.credit}</td>
                  <td className={td}>
                    {u.image!.license_url ? (
                      <a className="underline" href={u.image!.license_url} {...ext}>
                        {u.image!.license}
                      </a>
                    ) : (
                      u.image!.license
                    )}
                  </td>
                  <td className={td}>
                    <a className="underline" href={u.image!.page_url} {...ext}>
                      Wikimedia Commons
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </Section>
      )}
    </div>
  );
}
