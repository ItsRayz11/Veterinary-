import { describe, expect, it } from "vitest";
import {
  MAX_NOTE,
  MAX_RECENT,
  MAX_SAVED,
  noted,
  parseSaved,
  savedHref,
  toggled,
  visitedFirst,
  type SavedItem,
} from "./saved";

const drug: SavedItem = { kind: "drugs", slug: "fixturol", name: "Fixturol" };
const brand: SavedItem = { kind: "products", slug: "fixturol", name: "Fixture", note: "Fixturol" };

describe("saved medicines", () => {
  it("adds at the top and takes off on the second press", () => {
    const both = toggled(toggled([], drug), brand);
    expect(both).toEqual([brand, drug]); // the same slug as a drug and as a brand are two entries
    expect(toggled(both, { ...brand, name: "Renamed" })).toEqual([drug]);
  });

  it("never grows past the limit, dropping the oldest", () => {
    const many = Array.from({ length: MAX_SAVED }, (_, i) => ({ ...drug, slug: `d-${i}` }));
    const next = toggled(many, brand);
    expect(next).toHaveLength(MAX_SAVED);
    expect(next[0]).toEqual(brand);
    expect(next.at(-1)!.slug).toBe(`d-${MAX_SAVED - 2}`);
  });

  it("makes room in a full list without dropping an item that has a note", () => {
    const many = Array.from({ length: MAX_SAVED }, (_, i) => ({ ...drug, slug: `d-${i}` }));
    const next = toggled(noted(many, many.at(-1)!, "Keep me"), brand);
    expect(next).toHaveLength(MAX_SAVED);
    expect(next.at(-1)!.mine).toBe("Keep me");
    expect(next.some((i) => i.slug === `d-${MAX_SAVED - 2}`)).toBe(false);
  });

  it("keeps a note on the right item, and drops an empty one", () => {
    const list = noted([brand, drug], drug, "  Shake well  ");
    expect(list).toEqual([brand, { ...drug, mine: "Shake well" }]);
    expect(parseSaved(JSON.stringify(list))).toEqual(list);
    expect(noted(list, drug, " ")[1].mine).toBeUndefined();
    expect(noted(list, drug, "x".repeat(MAX_NOTE + 5))[1].mine).toHaveLength(MAX_NOTE);
  });

  it("remembers recent pages once each, newest first, up to the limit", () => {
    expect(visitedFirst([brand, drug], drug)).toEqual([drug, brand]);
    const many = Array.from({ length: MAX_RECENT }, (_, i) => ({ ...drug, slug: `d-${i}` }));
    expect(visitedFirst(many, brand)).toHaveLength(MAX_RECENT);
  });

  it("survives a round trip and links to the right page", () => {
    expect(parseSaved(JSON.stringify([drug, brand]))).toEqual([drug, brand]);
    expect(savedHref(brand)).toBe("/products/fixturol");
  });

  it.each([null, "", "nonsense", "{}", "null", "7"])("reads %j as an empty list", (raw) => {
    expect(parseSaved(raw)).toEqual([]);
  });

  it("drops damaged, repeated and unsafe entries and keeps the rest", () => {
    const raw = [
      null,
      drug,
      drug,
      { ...drug, kind: "admin" },
      { ...drug, slug: "../../login" },
      { ...drug, slug: "x", name: 5 },
      { ...drug, slug: "y", note: {} },
      brand,
    ];
    expect(parseSaved(JSON.stringify(raw))).toEqual([drug, brand]);
  });
});
