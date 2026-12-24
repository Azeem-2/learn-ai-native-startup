import { describe, expect, it } from "vitest";
import { checkAnswered, isRightCategory, readCases } from "./cases.ts";
import { buildReport, type EvalRow } from "./report.ts";

describe("the golden set", () => {
  const cases = readCases();
  it("has twenty cases, five held out, in the planned mix", () => {
    expect(cases).toHaveLength(20);
    expect(cases.filter((c) => c.held_out)).toHaveLength(5);
    expect(["common", "awkward", "costly"].map((k) => cases.filter((c) => c.kind === k).length)).toEqual([15, 3, 2]);
  });
  it("refuses to run until the expert has answered every case", () => {
    expect(() => checkAnswered([{ ...cases[0]!, expected: null }])).toThrow("hasn't answered 1 cases: C01");
    expect(() => checkAnswered([{ ...cases[0]!, expected: "Snacks" }])).toThrow("doesn't exist");
    expect(() => checkAnswered([{ ...cases[0]!, expected: "Rent" }])).not.toThrow();
  });
});
describe("scoring", () => {
  it("reads JSON with or without a code fence, and fails anything else", () => {
    expect(isRightCategory('{"category":"Rent"}', "Rent")).toBe(true);
    expect(isRightCategory('```json\n{"category":"Rent"}\n```', "Rent")).toBe(true);
    expect(isRightCategory("It is Rent", "Rent")).toBe(false);
    expect(isRightCategory('{"category":"rent"}', "Rent")).toBe(false);
  });
  it("reports each model's score, cost and failures, with held-out cases apart", () => {
    const row = (label: string, id: string, out: string, held_out = false): EvalRow => ({ provider: { label }, cost: 0.001, response: { output: out }, testCase: { vars: { line: "X" }, metadata: { id, expected: "Rent", held_out } } });
    const md = buildReport([row("a", "C1", '{"category":"Rent"}'), row("a", "C2", '{"category":"Sales"}'), row("a", "C3", '{"category":"Rent"}', true)]);
    expect(md).toContain("| a | 1 of 2 | $0.00100 | $0.0020 |");
    expect(md).toContain("**a, C2**");
    expect(md.split("## Held-out cases")[1]).toContain("1 of 1");
  });
});
