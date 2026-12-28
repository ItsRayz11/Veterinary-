import { describe, expect, it } from "vitest";
import { ABBREVIATIONS, findAbbreviations } from "./abbreviations";

const found = (q: string) => findAbbreviations(q).flatMap((g) => g.items.map(([short]) => short));

describe("abbreviations", () => {
  it("lists each one once", () => {
    const all = found("");
    expect(new Set(all).size).toBe(all.length);
    expect(findAbbreviations("  ")).toBe(ABBREVIATIONS);
  });

  it("finds by any spelling and by meaning", () => {
    expect(found("b.i.d.")).toContain("BID");
    expect(found("twice a")).toEqual(["BID"]);
    expect(found("subcut")).toEqual(["SC, SQ"]);
    expect(found("zzz")).toEqual([]);
  });
});
