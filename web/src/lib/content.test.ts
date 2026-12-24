import { describe, expect, it } from "vitest";
import { articleDate, siteName } from "./content";
import { jobType } from "./listings";

describe("article helpers", () => {
  it("writes the same date everywhere, whatever the time zone", () => {
    expect(articleDate("2026-12-24T23:30:00Z")).toBe("24 December 2026");
    expect(articleDate(null)).toBe("");
  });

  it("shows a readable site name for a source", () => {
    expect(siteName("https://www.uvas.edu.pk/news/1")).toBe("uvas.edu.pk");
    expect(siteName("not an address")).toBe("not an address");
  });

  it("leaves an unstated job type out instead of showing a code", () => {
    expect(jobType("unspecified")).toBe("");
    expect(jobType("full_time")).toBe("Full time");
  });
});
