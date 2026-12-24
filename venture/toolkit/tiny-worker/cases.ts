import { readFileSync } from "node:fs";
import { CATEGORIES } from "./tools.ts";

export interface GoldenCase { id: string; input: string; kind: "common" | "awkward" | "costly"; held_out: boolean; expected: string | null }

export function readCases(path = new URL("golden/cases.jsonl", import.meta.url)): GoldenCase[] {
  return readFileSync(path, "utf8").trim().split("\n").map((l) => JSON.parse(l) as GoldenCase);
}

/** Refuses a golden set the expert hasn't finished, or one with a category that doesn't exist. */
export function checkAnswered(cases: GoldenCase[]): void {
  const names = new Set<string>(CATEGORIES.map((c) => c.name));
  const missing = cases.filter((c) => c.expected === null).map((c) => c.id);
  if (missing.length) throw new Error(`The expert hasn't answered ${missing.length} cases: ${missing.join(", ")}.`);
  const unknown = cases.filter((c) => !names.has(c.expected!)).map((c) => c.id);
  if (unknown.length) throw new Error(`These cases use a category that doesn't exist: ${unknown.join(", ")}.`);
}

/** The exact check: is the category right? Code decides this, never a judge model. */
export function isRightCategory(output: string, expected: string): boolean {
  try { return (JSON.parse(output.replace(/^```(?:json)?|```$/gm, "")) as { category?: unknown }).category === expected; }
  catch { return false; }
}
