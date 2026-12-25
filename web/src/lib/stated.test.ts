import { describe, expect, it } from "vitest";
import { compositionRows, parseStated } from "./stated";

/** Shapes the importers write (api/apps/ingestion/adapters); names and numbers are invented. */
const NOTE = "\n\nStrengths were not read automatically; check them against the source.";

describe("parseStated", () => {
  it("reads a UK entry, keeping a value that holds a semicolon", () => {
    const s = parseStated(
      "Target species: Cats, Dogs; Form: Shampoo; Therapeutic group: Group A; Group B; Distribution category: POM-V; Authorisation route: National; Territory: Great Britain; Summary of product characteristics: https://example.org/SPC_1.PDF\n\nComposition as stated by the source: Fixturol, Testazole" +
        NOTE,
    );
    expect(s.composition).toEqual(["Fixturol, Testazole"]);
    expect(Object.fromEntries(s.facts)).toEqual({
      "Target species": "Cats, Dogs",
      Form: "Shampoo",
      "Therapeutic group": "Group A; Group B",
      "Distribution category": "POM-V",
      Territory: "Great Britain",
    });
    expect(s.spc).toBe("https://example.org/SPC_1.PDF");
  });
  it("reads a US entry and writes a unit dose plainly", () => {
    const s = parseStated(
      "US FDA marketing category: ANADA (ANADA000000). United States labelling; says nothing about availability or approval in other countries. Dosage form: Tablet, Film Coated.\n\nComposition as stated by the source: Fixturol 18.2 mg per 1 1; Testazole 0.02 g per 1 mL" +
        NOTE,
    );
    expect(s.composition).toEqual(["Fixturol 18.2 mg per unit", "Testazole 0.02 g per 1 mL"]);
    expect(s.facts).toEqual([
      ["Form", "Tablet, Film Coated"],
      ["US marketing category", "ANADA (ANADA000000)"],
    ]);
  });
  it("reads a Canadian entry", () => {
    const s = parseStated(
      "Health Canada status: Marketed (since 09-APR-1999). Source: Health Canada Drug Product Database, DRUG_CODE 1, record updated 22-MAR-2025. Form: Powder. Route: Oral.\n\nComposition as stated by the source: Fixturol 114 MG",
    );
    expect(s.facts).toEqual([
      ["Form", "Powder"],
      ["Route", "Oral"],
      ["Health Canada status", "Marketed (since 09-APR-1999)"],
    ]);
  });
  it("reads a Pakistani application", () => {
    const s = parseStated(
      "Listed in DRAP's public list of applications for registration of veterinary drugs. This is an application, not a registration. Applications: Form-5\n\nComposition as stated by the source: Each 1000ml Contains: | Fixturol\u00a022.65gm",
    );
    expect(s).toEqual({
      composition: ["Each 1000ml Contains:", "Fixturol 22.65gm"],
      facts: [],
      spc: null,
    });
  });
  it.each(["", null, undefined, "A hand-written description."])("finds nothing in %s", (t) => {
    expect(parseStated(t)).toEqual({ composition: [], facts: [], spc: null });
  });
});

describe("compositionRows", () => {
  it("splits a name from its amount and takes the basis out", () => {
    expect(
      compositionRows(["Each 1000ml Contains:", "Fixturol 22.65gm", "Testazole B2....1,000 I.U."]),
    ).toEqual({
      basis: "Each 1000ml Contains",
      rows: [
        { name: "Fixturol", strength: "22.65gm" },
        { name: "Testazole B2", strength: "1,000 I.U." },
      ],
    });
  });
  it("keeps a line whole when no amount is clear", () => {
    const lines = ["Fixturol, Testazole", "Fixtuvirus strain 12 grown in cells"];
    expect(compositionRows(lines).rows).toEqual(lines.map((name) => ({ name, strength: "" })));
  });
  it("never mixes two bases", () => {
    const lines = ["Each ml contains:", "A 1 mg", "Each vial contains:", "B 2 mg"];
    expect(compositionRows(lines)).toEqual({
      basis: "",
      rows: lines.map((name) => ({ name, strength: "" })),
    });
  });
});
