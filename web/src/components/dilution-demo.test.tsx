import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DilutionDemo, split } from "./dilution-demo";

describe("dilution example", () => {
  it("always fills exactly one litre, from the weakest to the undiluted stock", () => {
    for (let t = 0.5; t <= 10; t += 0.5) {
      const { stock, water } = split(t);
      expect(stock).toBe(t * 100);
      expect(stock + water).toBe(1000);
    }
  });
  it("shows the starting split and says it is an example", () => {
    const html = renderToStaticMarkup(<DilutionDemo />);
    expect(html).toContain("250 mL");
    expect(html).toContain("750 mL");
    expect(html).toContain("Worked example");
  });
});
