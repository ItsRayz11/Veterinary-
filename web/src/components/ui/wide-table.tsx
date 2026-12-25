import type { ReactNode } from "react";

/**
 * A table that stays a table on phones: the columns keep their places and a wide one scrolls
 * sideways inside its card. For a few short columns read across; long rows belong in `DataTable`.
 */
export function WideTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: ReactNode[][];
}) {
  return (
    <div role="region" aria-label={caption} tabIndex={0} className="card overflow-x-auto">
      <table className="data-table w-full border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c}
                scope="col"
                className="whitespace-nowrap border-b border-border bg-surface-2 px-3 py-2.5 font-medium text-muted sm:px-4"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>*]:border-0">
          {rows.map((cells, i) => (
            <tr key={i}>
              {cells.map((cell, j) => {
                const cls = `border-b border-border px-3 py-2.5 align-top sm:px-4 ${
                  columns.length > 3 ? "min-w-28" : ""
                }`;
                return j === 0 ? (
                  <th key={j} scope="row" className={`${cls} font-medium`}>
                    {cell}
                  </th>
                ) : (
                  <td key={j} className={`${cls} tabular`}>
                    {cell}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
