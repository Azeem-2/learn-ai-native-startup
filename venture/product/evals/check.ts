// npm run evals:check. Scores the last recorded run of the connector evals again, with no key and no model.
// With no recording it says so, and never counts that as a pass. `report.ts --record` writes the recordings.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TOOLS, type ToolDef } from "../src/tools/index.ts";
import { sha256 } from "../src/core/hash.ts";
import { cases, fresh, fresh2, intents } from "./connector/tests.ts";
import { judge, scoreConnector, scoreIntent, TARGETS, type Call, type Result, type Row } from "./score.ts";

export interface Recording { recorded_on: string; model: string; tools: string; answers: { id: string; calls: Call[]; said?: string }[] }
/** Changes when a tool's name or description does. A recording made before that says nothing about the tools of today. */
export const toolsMark = () => sha256(JSON.stringify((TOOLS as readonly ToolDef[]).map((t) => [t.name, t.description])));
const MISSING: Result = { pass: false, score: 0, reason: "No answer.", tools: false, needless: [] };
/** Scores each request of a set. One that has no answer is a miss. */
export function rowsOf(kind: "connector" | "fresh" | "fresh-2" | "intents", answers: Recording["answers"]): Row[] {
  const all = kind === "intents" ? intents().map((i) => ({ id: i.id, q: i.q, wall: false, score: (calls: Call[]) => scoreIntent(i, calls) })) : ({ connector: cases, fresh, "fresh-2": fresh2 }[kind]()).map((c) => ({ id: c.id, q: c.q, wall: Boolean(c.other_company), score: (calls: Call[], said?: string) => scoreConnector(c, calls, said) }));
  return all.map((c) => { const a = answers.find((x) => x.id === c.id); return { name: c.id, q: c.q, wall: c.wall, result: a ? c.score(a.calls, a.said) : MISSING }; });
}
export function check(kind: "connector" | "intents", r: Recording | null, mark: string, targets = TARGETS): { state: "passed" | "failed" | "not run" | "out of date"; lines: string[] } {
  if (!r) return { state: "not run", lines: [`${kind}: no recorded run yet. Nothing is known about how a real model chooses.`] };
  const rows = rowsOf(kind, r.answers), { pass, lines } = judge(rows, targets);
  const all = [`${kind}, recorded on ${r.recorded_on} with ${r.model}.`, ...lines.map((l) => `  ${l.replaceAll("**", "")}`), ...rows.filter((x) => !x.result.pass || x.result.needless.length).map((x) => `  ${x.name}: ${x.result.reason}`)];
  if (!pass) return { state: "failed", lines: all };
  return r.tools === mark ? { state: "passed", lines: all } : { state: "out of date", lines: [...all, `  The tools have changed since. Run it again before you rely on this.`] };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const mark = await toolsMark();
  for (const kind of ["connector", "intents"] as const) {
    const file = new URL(`./connector/recorded-${kind}.json`, import.meta.url), { state, lines } = check(kind, existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Recording) : null, mark);
    console.log(`[${state}] ${lines.join("\n")}`);
    if (process.env.GITHUB_ACTIONS && state !== "passed") console.log(`::${state === "failed" ? "error" : "warning"}::${kind} eval ${state}`);
    if (state === "failed") process.exitCode = 1;
  }
}
