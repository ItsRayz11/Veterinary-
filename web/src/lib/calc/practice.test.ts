import { describe, expect, it } from "vitest";
import { isCorrect, practiceTest, QUESTION_KINDS } from "./practice";

describe("practiceTest", () => {
  it("gives the same test for the same seed and another for another seed", () => {
    expect(practiceTest(7)).toEqual(practiceTest(7));
    expect(practiceTest(7)).not.toEqual(practiceTest(8));
  });

  it("covers every kind, repeats no question and always has a usable answer", () => {
    for (let seed = 0; seed < 300; seed++) {
      const test = practiceTest(seed, 20);
      expect(test).toHaveLength(20);
      expect(new Set(test.map((q) => q.text)).size).toBe(20);
      expect(new Set(test.slice(0, QUESTION_KINDS).map((q) => q.topic)).size).toBe(QUESTION_KINDS);
      for (const q of test) {
        expect(q.answer).toMatch(/^\d+\.\d{2}$/);
        expect(Number(q.answer)).toBeGreaterThan(0);
        expect(q.steps.length).toBeGreaterThan(0);
        expect(isCorrect(q.answer, q.answer)).toBe(true);
      }
    }
  });
});

describe("isCorrect", () => {
  it.each([
    ["2.5", "2.50", true],
    ["2,5", "2.50", true],
    ["2.51", "2.50", true],
    ["2.6", "2.50", false],
    ["", "0.00", false],
    ["abc", "2.50", false],
  ])("%s for %s is %s", (typed, answer, expected) => {
    expect(isCorrect(typed, answer)).toBe(expected);
  });
});
