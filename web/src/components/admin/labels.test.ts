import { describe, expect, it } from "vitest";
import { modelName, summaryText, taskName } from "./labels";

describe("admin labels", () => {
  it("names record types and jobs, and keeps unknown ones readable", () => {
    expect(modelName("pharma.product")).toBe("Products");
    expect(modelName("pharma.new_thing")).toBe("New thing");
    expect(taskName("link-check")).toBe("Check source links");
    expect(taskName("some-new-job")).toBe("Some new job");
  });
  it("writes a job result without JSON and without losing a value", () => {
    expect(summaryText({ checked: 120, stopped_early: false, by: { ok: 1 }, ids: [3, 4] })).toBe(
      "Checked 120 · Stopped early no · By (Ok 1) · Ids 3, 4",
    );
    expect(summaryText({})).toBe("");
    expect(summaryText({ note: null, list: [] })).toBe("Note none · List none");
  });
});
