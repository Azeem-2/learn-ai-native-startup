// Turns Promptfoo's results into eval-report.md.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isRightCategory } from "./cases.ts";

export interface EvalRow { provider: { label?: string; id?: string }; response?: { output?: string; error?: string }; cost?: number; testCase: { metadata: { id: string; expected: string; held_out: boolean }; vars: { line: string } } }

export function buildReport(rows: EvalRow[]): string {
  const out = ["# Eval report", ""];
  const models = [...new Set(rows.map((r) => r.provider.label ?? r.provider.id ?? "unknown"))];
  for (const held of [false, true]) {
    const set = rows.filter((r) => r.testCase.metadata.held_out === held);
    if (!set.length) continue;
    out.push(`## ${held ? "Held-out cases" : "Working cases"}`, "", "| Model | Right | Cost per job | Total cost |", "| --- | --- | --- | --- |");
    const failures: string[] = [];
    for (const model of models) {
      const mine = set.filter((r) => (r.provider.label ?? r.provider.id) === model);
      const right = mine.filter((r) => isRightCategory(r.response?.output ?? "", r.testCase.metadata.expected));
      const cost = mine.reduce((s, r) => s + (r.cost ?? 0), 0);
      out.push(`| ${model} | ${right.length} of ${mine.length} | $${(cost / mine.length).toFixed(5)} | $${cost.toFixed(4)} |`);
      for (const r of mine) if (!right.includes(r)) failures.push(`- **${model}, ${r.testCase.metadata.id}** \`${r.testCase.vars.line}\`: expected ${r.testCase.metadata.expected}, got \`${r.response?.output ?? r.response?.error ?? "nothing"}\``);
    }
    out.push("", "### Failures", "", ...(failures.length ? failures : ["None."]), "");
  }
  return out.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { results } = JSON.parse(readFileSync("eval-results.json", "utf8")) as { results: { results: EvalRow[] } };
  writeFileSync("eval-report.md", buildReport(results.results));
}
