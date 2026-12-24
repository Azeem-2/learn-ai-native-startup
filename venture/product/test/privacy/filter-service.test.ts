// The service around the model: decoding, positions, and what it answers. The model itself isn't in the repo, so
// these use made-up label scores. How well the real model does is in docs/privacy-filter-eval.md.
import { expect, it } from "vitest";
import { bestPath } from "../../privacy-filter/decode.ts";

const LABELS = ["O", "B-p", "I-p", "E-p", "S-p", "B-q", "I-q", "E-q", "S-q"], row = (scores: Record<string, number>) => Float64Array.from(LABELS, (l) => scores[l] ?? -9), read = (rows: Record<string, number>[], caution = 0) => bestPath(rows.map(row), LABELS, caution).map((l) => LABELS[l]);

it("always gives whole details, even when the best label for each token doesn't fit together", () => {
  expect(read([{ O: -0.1 }, { "B-p": -0.2, O: -3 }, { "I-q": -0.5, "E-p": -0.9 }, { O: -0.1 }])).toEqual(["O", "B-p", "E-p", "O"]);
  expect(read([{ "I-p": -0.1, "S-p": -2, O: -4 }])).toEqual(["S-p"]); // it can't start in the middle
  expect(read([{ O: -0.1 }, { "B-p": -0.1, "S-p": -1, O: -5 }])).toEqual(["O", "S-p"]); // or stop in the middle
  expect(read([])).toEqual([]);
});
it("marks more when told to be more careful", () => {
  const unsure = [{ O: -0.3, "S-p": -1.4 }];
  expect([read(unsure), read(unsure, 2)]).toEqual([["O"], ["S-p"]]);
});
