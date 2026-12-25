"use client";

import { CrudSection } from "./crud-section";
import { useList } from "./tabs";

interface Schedule extends Record<string, unknown> {
  id: number;
  title: string;
  kind: string;
  species_name: string;
  steps: string;
  review_status: string;
  status_label: string;
}

/** Vaccination and deworming schedules: written and edited here, approved in the review queue. */
export function SchedulesTab() {
  const lookups = useList<{ id: number; name: string; kind: string }>(
    "/staff/care-schedule-choices/",
  );
  const options = (kind: string) =>
    (lookups.rows ?? [])
      .filter((x) => x.kind === kind)
      .map((x) => [String(x.id), x.name] as [string, string]);
  return (
    <CrudSection<Schedule>
      path="/staff/care-schedules"
      caption="Care schedules"
      empty="No schedules yet."
      newLabel="Add a schedule"
      intro="Approve a schedule in the Review queue. Somebody other than its author must approve it."
      defaults={{ kind: "vaccination", anchor: "birth", country: "" }}
      dynamicOptions={{
        species: [["", "Choose"], ...options("species")],
        country: [["", "Any country"], ...options("country")],
      }}
      fields={[
        { name: "title", label: "Title" },
        {
          name: "kind",
          label: "Type",
          type: "select",
          options: [
            ["vaccination", "Vaccination"],
            ["deworming", "Deworming"],
          ],
        },
        { name: "species", label: "Animal", type: "select" },
        { name: "country", label: "Country", type: "select" },
        {
          name: "anchor",
          label: "Counted from",
          type: "select",
          options: [
            ["birth", "Date of birth"],
            ["first", "Date of the first dose"],
            ["last", "Date of the last dose"],
          ],
        },
        {
          name: "steps",
          label: "Steps, one a line",
          type: "textarea",
          hint: "16 weeks | What is given | note. Repeating: 14 days, then every 2 weeks | What is given",
        },
        { name: "notes", label: "Notes", type: "textarea" },
        { name: "source_url", label: "Link to the source", type: "url" },
      ]}
      columns={[
        {
          header: "Schedule",
          render: (r) => (
            <>
              {r.title}
              <p className="text-xs text-muted">
                {r.species_name} · {r.kind}
              </p>
            </>
          ),
        },
        {
          header: "Steps",
          render: (r) => <span className="whitespace-pre-line text-xs">{r.steps}</span>,
        },
        { header: "Status", render: (r) => r.status_label },
      ]}
    />
  );
}
