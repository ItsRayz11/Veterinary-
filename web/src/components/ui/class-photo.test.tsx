import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CLASS_PHOTOS } from "./class-photo";

describe("drug class photos", () => {
  const taxonomy = readFileSync("../api/apps/pharma/taxonomy.py", "utf8");
  const tree = taxonomy.slice(taxonomy.indexOf("CLASS_TREE"), taxonomy.indexOf("\n]\n"));
  const slugs = [...tree.matchAll(/, "([^"]+)"\),/g)].map((m) =>
    m[1].toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  );

  it("gives every class a stored photo with a credit, a licence and a source", () => {
    expect(slugs.length).toBeGreaterThan(20);
    expect(Object.keys(CLASS_PHOTOS).sort()).toEqual([...slugs].sort());
    for (const c of Object.values(CLASS_PHOTOS)) {
      expect(existsSync(path.join("public", c.file)), c.file).toBe(true);
      expect(c.alt && c.credit && c.license).toBeTruthy();
      expect(c.page).toMatch(/^https:\/\//);
    }
  });
});
