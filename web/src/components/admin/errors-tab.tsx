"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/primitives";
import { apiSend } from "@/lib/client-api";
import { ROW, ROWS, ROW_BUTTON } from "./parts";
import { ListShell, errText, fmt, useList } from "./tabs";

interface Row {
  id: number;
  message: string;
  stack: string;
  path: string;
  count: number;
  first_seen: string;
  last_seen: string;
  release: string;
}

export function ErrorsTab() {
  const list = useList<Row>("/staff/errors");
  const [error, setError] = useState<string | null>(null);

  async function resolve(id: number) {
    try {
      await apiSend("POST", `/staff/errors/${id}/resolve`, {});
      list.reload();
    } catch (e) {
      setError(errText(e));
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="danger">{error}</Alert>}
      <ListShell list={list} empty="No open errors reported.">
        {(rows) => (
          <ul className={ROWS}>
            {rows.map((r) => (
              <li key={r.id} className={ROW}>
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <p className="font-medium">{r.message}</p>
                  <p className="text-xs text-muted">
                    {r.count} time{r.count === 1 ? "" : "s"} · {r.path || "unknown page"} · last{" "}
                    {fmt(r.last_seen)}
                    {r.release && ` · release ${r.release}`}
                  </p>
                  {r.stack && (
                    <details>
                      <summary className="fold flex min-h-11 cursor-pointer items-center text-xs text-text-2 lg:min-h-8">
                        Technical details
                      </summary>
                      <pre className="whitespace-pre-wrap text-xs [overflow-wrap:anywhere]">
                        {r.stack}
                      </pre>
                    </details>
                  )}
                </div>
                <button
                  type="button"
                  className={ROW_BUTTON}
                  aria-label={`Resolve: ${r.message}`}
                  onClick={() => resolve(r.id)}
                >
                  Resolve
                </button>
              </li>
            ))}
          </ul>
        )}
      </ListShell>
    </div>
  );
}
