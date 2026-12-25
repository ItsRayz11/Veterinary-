import { describe, expect, it } from "vitest";
import { parseStock } from "./stock-paste";

describe("parseStock", () => {
  it("reads a spreadsheet paste by its headings, in any order", () => {
    const { rows, error } = parseStock(
      "Qty\tMedicine Name\tPack Size\tPrice\tExpiry\tShelf\n1,200\tFixture A\t100 mL\t1,250.50\t02/2028\tB3\n",
    );
    expect(error).toBeNull();
    expect(rows).toEqual([
      {
        quantity: 1200,
        brand: "Fixture A",
        pack: "100 mL",
        price: "1250.50",
        expires_on: "2028-02-29",
      },
    ]);
  });
  it("reads quoted CSV cells", () => {
    expect(parseStock('name,company\n"Fixture, forte","Say ""Vet"""').rows).toEqual([
      { brand: "Fixture, forte", maker: 'Say "Vet"' },
    ]);
  });
  it("names the columns it does not understand", () => {
    expect(parseStock("Name,Qty (boxes),Shelf\nA,4,B3").ignored).toEqual(["Qty (boxes)", "Shelf"]);
  });
  it("leaves an empty quantity alone instead of saving zero", () => {
    expect(parseStock("name,qty,low\nA,,").rows).toEqual([{ brand: "A" }]);
  });
  it.each([
    ["only one line", "name"],
    ["no name column", "qty\n4"],
    ["a word as quantity", "name,qty\nA,many"],
    ["a day and month in unknown order", "name,expiry\nA,03/04/2027"],
    ["a missing name", "name,qty\n,4"],
    ["a negative price", "name,price\nA,-4"],
  ])("refuses %s", (_, text) => {
    const r = parseStock(text);
    expect(r.error).toBeTruthy();
    expect(r.rows).toEqual([]);
  });
});
