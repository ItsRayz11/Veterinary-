"use client";

import { useState, type ReactNode } from "react";
import { Button, Field, Select, TextInput } from "@/components/ui/forms";
import { Modal } from "@/components/ui/modal";
import { Alert, DataTable, td } from "@/components/ui/primitives";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { apiSend } from "@/lib/client-api";
import { ModelPicker } from "./model-picker";
import { ROW_BUTTON, SubHead } from "./parts";
import { ListShell, errText, useList } from "./tabs";

export interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "textarea" | "number" | "select" | "checkbox" | "url" | "model";
  options?: readonly (readonly [string, string])[];
  hint?: string;
  /** Suggested values for a text field (free text is still allowed). */
  suggestions?: readonly string[];
  /** Suggestions that depend on the other form values (e.g. the chosen provider). */
  suggestionsFor?: (form: Record<string, unknown>) => readonly string[];
  /** Only editable when creating. */
  createOnly?: boolean;
  /** Hidden while creating (shown when editing an existing row). */
  editOnly?: boolean;
}
export interface Column<R> {
  header: string;
  render: (row: R) => ReactNode;
  /** The word phones show after the value, where the column heading is not visible. */
  unit?: string;
  /** Left out on phones: a detail that the Edit form also shows. */
  wide?: boolean;
}
export interface RowAction<R> {
  label: string;
  /** Posts to `${path}/${id}/${post}/`. */
  post?: string;
  /** May return a short message to show to the admin. */
  run?: (row: R) => Promise<unknown>;
  show?: (row: R) => boolean;
  danger?: boolean;
  /** The next step for this record: a button on the row instead of a line in its menu. */
  main?: boolean;
  confirm?: string;
}

type Row = { id: number } & Record<string, unknown>;

/** Numbers and short choices share a row on phones; everything else takes the full width. */
const isShort = (f: FieldDef) =>
  !f.hint &&
  (f.type === "number" || (f.type === "select" && !!f.options?.every(([, l]) => l.length <= 18)));

/** One reusable list + create/edit modal + row actions for admin resources backed by the API. */
export function CrudSection<R extends Row>({
  path,
  fields,
  columns,
  actions = [],
  newLabel,
  empty,
  caption,
  title,
  help,
  canEdit = true,
  canCreate = true,
  defaults = {},
  notice: standing,
  dynamicOptions = {},
  onFieldChange,
  onCreated,
}: {
  path: string;
  fields: FieldDef[];
  columns: Column<R>[];
  actions?: RowAction<R>[];
  newLabel?: string;
  empty: string;
  caption: string;
  /** Heading of this list; its explanation goes behind (?) and "add" sits beside it. */
  title?: string;
  help?: ReactNode;
  canEdit?: boolean;
  canCreate?: boolean;
  defaults?: Record<string, unknown>;
  /** One line that must stay in sight, such as a rule or a limit. */
  notice?: ReactNode;
  /** Options for select fields that depend on other data (e.g. a list of providers). */
  dynamicOptions?: Record<string, readonly (readonly [string, string])[]>;
  /** Extra values to fill in when a field changes (e.g. provider presets). Only on create. */
  onFieldChange?: (name: string, value: unknown) => Record<string, unknown> | undefined;
  /** Called with the new row after a successful create. */
  onCreated?: (row: R) => void;
}) {
  const list = useList<R>(`${path}/`);
  const [editing, setEditing] = useState<R | "new" | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function open(row: R | "new") {
    setError(null);
    setForm(row === "new" ? { ...defaults } : { ...row });
    setEditing(row);
  }

  async function save() {
    if (!editing) return;
    setBusy("save");
    setError(null);
    try {
      if (editing === "new") {
        const created = await apiSend<R>("POST", `${path}/`, form);
        if (created && onCreated) onCreated(created);
      } else {
        const body: Record<string, unknown> = {};
        for (const f of fields) if (!f.createOnly) body[f.name] = form[f.name];
        await apiSend("PATCH", `${path}/${editing.id}/`, body);
      }
      setEditing(null);
      list.reload();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }

  async function act(a: RowAction<R>, row: R) {
    if (a.confirm && !window.confirm(a.confirm)) return;
    setBusy(`${a.label}-${row.id}`);
    setError(null);
    setNotice(null);
    try {
      if (a.run) {
        const out = await a.run(row);
        if (typeof out === "string") setNotice(out);
      } else if (a.post) await apiSend("POST", `${path}/${row.id}/${a.post}/`, {});
      list.reload();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }

  const add = canCreate && newLabel && (
    <Button onClick={() => open("new")} variant="secondary">
      {newLabel}
    </Button>
  );
  const tools = (r: R) => {
    const shown = actions.filter((a) => !a.show || a.show(r));
    const main = shown.find((a) => a.main);
    const items: RowMenuItem[] = [
      ...(canEdit ? [{ label: "Edit", onClick: () => open(r) }] : []),
      ...shown
        .filter((a) => a !== main)
        .map((a) => ({
          label: a.label,
          danger: a.danger,
          disabled: busy === `${a.label}-${r.id}`,
          onClick: () => void act(a, r),
        })),
    ];
    return (
      <>
        {main && (
          <button
            type="button"
            disabled={busy === `${main.label}-${r.id}`}
            className={`${ROW_BUTTON} row-main sm:w-28`}
            onClick={() => act(main, r)}
          >
            {main.label}
          </button>
        )}
        <RowMenu
          label={`Actions for ${r.name ?? r.title ?? r.task ?? r.kind ?? r.id}`}
          items={items}
        />
      </>
    );
  };

  return (
    <div className="space-y-2">
      {title ? <SubHead title={title} help={help} action={add} /> : add}
      {standing && <p className="text-sm text-text-2">{standing}</p>}
      {error && !editing && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="info">{notice}</Alert>}
      <ListShell list={list} empty={empty}>
        {(rows) => (
          <DataTable records caption={caption} columns={[...columns.map((c) => c.header), ""]}>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  {columns.map((c) => (
                    <td
                      key={c.header}
                      className={`${td} break-words sm:max-lg:px-2 ${c.wide ? "wide-only" : ""}`}
                      data-unit={c.unit}
                    >
                      {c.render(r)}
                    </td>
                  ))}
                  <td className={`${td} row-tools text-right whitespace-nowrap sm:!px-1`}>
                    {tools(r)}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </ListShell>

      <Modal
        open={!!editing}
        title={editing === "new" ? (newLabel ?? "New") : "Edit"}
        onClose={() => setEditing(null)}
      >
        <div className="flex flex-wrap items-end gap-3">
          {error && (
            <div className="basis-full">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          {fields
            .filter((f) => (editing === "new" ? !f.editOnly : !f.createOnly))
            .map((f) => {
              const id = `f-${f.name}`;
              const v = form[f.name];
              const set = (x: unknown) =>
                setForm((s) => ({
                  ...s,
                  [f.name]: x,
                  ...(editing === "new" ? onFieldChange?.(f.name, x) : undefined),
                }));
              const suggestions = f.suggestionsFor ? f.suggestionsFor(form) : f.suggestions;
              if (f.type === "checkbox")
                return (
                  <label
                    key={f.name}
                    className="flex min-h-11 basis-full items-center gap-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={!!v}
                      onChange={(e) => set(e.target.checked)}
                      className="size-4"
                    />
                    {f.label}
                    {f.hint && <span className="text-xs text-muted">({f.hint})</span>}
                  </label>
                );
              return (
                <div key={f.name} className={isShort(f) ? "min-w-0 flex-1 basis-32" : "basis-full"}>
                  <Field id={id} label={f.label} hint={f.hint}>
                    {f.type === "select" ? (
                      <Select id={id} value={String(v ?? "")} onChange={(e) => set(e.target.value)}>
                        {(f.options ?? dynamicOptions[f.name])?.map(([val, lab]) => (
                          <option key={val} value={val}>
                            {lab}
                          </option>
                        ))}
                      </Select>
                    ) : f.type === "model" ? (
                      <ModelPicker
                        id={id}
                        value={String(v ?? "")}
                        onChange={set}
                        models={suggestions ?? []}
                      />
                    ) : f.type === "textarea" ? (
                      <textarea
                        id={id}
                        value={String(v ?? "")}
                        rows={4}
                        onChange={(e) => set(e.target.value)}
                        className="neo-inset w-full rounded-lg border border-border px-3 py-2 text-sm"
                      />
                    ) : (
                      <>
                        <TextInput
                          id={id}
                          type={f.type === "number" ? "number" : f.type === "url" ? "url" : "text"}
                          value={String(v ?? "")}
                          list={suggestions ? `${id}-list` : undefined}
                          onChange={(e) => set(e.target.value)}
                        />
                        {suggestions && (
                          <datalist id={`${id}-list`}>
                            {suggestions.map((m) => (
                              <option key={m} value={m} />
                            ))}
                          </datalist>
                        )}
                      </>
                    )}
                  </Field>
                </div>
              );
            })}
        </div>
        <div className="dialog-actions">
          <Button variant="secondary" onClick={() => setEditing(null)}>
            Cancel
          </Button>
          <Button loading={busy === "save"} onClick={save}>
            Save
          </Button>
        </div>
      </Modal>
    </div>
  );
}
