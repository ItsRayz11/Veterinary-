"use client";

import { useState } from "react";
import { Button } from "@/components/ui/forms";
import { Alert, DataTable, td } from "@/components/ui/primitives";
import { apiSend } from "@/lib/client-api";
import { SafeLink } from "./pipeline-ui";
import { ListShell, errText, fmt, useList } from "./tabs";

interface Row {
  id: number;
  kind: "jobs" | "scholarships";
  title: string;
  organization: string;
  country_name: string | null;
  description: string;
  apply_url: string;
  closes_on: string | null;
  submitted_by: string;
  created_at: string;
}

export function ListingsTab({ onChanged }: { onChanged: () => void }) {
  const list = useList<Row>("/staff/listings");
  const [error, setError] = useState<string | null>(null);

  async function decide(r: Row, decision: "approve" | "reject") {
    let note = "";
    if (decision === "reject") {
      note = window.prompt("Reason for rejecting this listing?") ?? "";
      if (!note.trim()) return;
    }
    try {
      await apiSend("POST", `/staff/listings/${r.kind}/${r.id}/${decision}`, { note });
      setError(null);
      list.reload();
      onChanged();
    } catch (e) {
      setError(errText(e));
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="danger">{error}</Alert>}
      <p className="text-sm text-text-2">
        Check that the link is real, the details match and nobody is asked to pay.
      </p>
      <ListShell
        list={list}
        empty="No jobs or scholarships waiting."
        hint="Visitors can post one from the Jobs and Scholarships pages, and the newsroom adds its own."
      >
        {(rows) => (
          <DataTable
            records
            caption="Listings waiting for moderation"
            columns={["Listing", "By", "Description", "Actions"]}
          >
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.kind}-${r.id}`}>
                  <td className={td}>
                    <SafeLink href={r.apply_url} label={r.title} wrap className="font-medium" />
                    <p className="text-xs text-muted">
                      {r.kind === "jobs" ? "Job" : "Scholarship"} · {r.organization} ·{" "}
                      {r.country_name ?? "no country"}
                      {r.closes_on && ` · closes ${r.closes_on}`}
                    </p>
                  </td>
                  <td className={td}>
                    {r.submitted_by}
                    <p className="text-xs text-muted">{fmt(r.created_at)}</p>
                  </td>
                  <td className={`${td} own-line`}>
                    {r.description && (
                      <details>
                        <summary className="fold flex min-h-11 cursor-pointer items-center text-primary lg:min-h-8">
                          Read the description
                        </summary>
                        <span className="block whitespace-pre-line">{r.description}</span>
                      </details>
                    )}
                  </td>
                  <td className={`${td} row-actions space-x-2 lg:whitespace-nowrap`}>
                    <Button onClick={() => decide(r, "approve")}>Approve</Button>
                    <Button variant="secondary" onClick={() => decide(r, "reject")}>
                      Reject
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </ListShell>
    </div>
  );
}
