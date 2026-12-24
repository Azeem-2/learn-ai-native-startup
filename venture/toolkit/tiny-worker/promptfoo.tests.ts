// Promptfoo loads its cases from here. HELD_OUT=1 runs the held-out five instead.
import { checkAnswered, isRightCategory, readCases } from "./cases.ts";

export default function tests() {
  const cases = readCases();
  checkAnswered(cases);
  return cases.filter((c) => c.held_out === (process.env.HELD_OUT === "1")).map((c) => ({
    description: `${c.id} (${c.kind})`,
    vars: { line: c.input },
    metadata: { id: c.id, kind: c.kind, held_out: c.held_out, expected: c.expected },
    assert: [
      { type: "javascript", metric: "category", value: (output: string) => isRightCategory(output, c.expected!) },
      { type: "llm-rubric", metric: "reason", weight: 0, value: `The reason given for the bank line "${c.input}" is sound: it follows from the line itself and doesn't invent facts.` },
    ],
  }));
}
