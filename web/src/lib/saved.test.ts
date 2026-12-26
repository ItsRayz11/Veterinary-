import { describe, expect, it } from "vitest";
import { MAX_SAVED, parseSaved, savedHref, toggled, type SavedItem } from "./saved";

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
