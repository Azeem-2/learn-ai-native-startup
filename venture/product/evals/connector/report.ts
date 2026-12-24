// Reads Promptfoo's results, writes a dated report with every miss, and fails below any target in ../score.ts.
//   node evals/connector/report.ts [results.json] [--as connector|fresh|fresh-2|intents|attacks] [--record connector|intents]
// --record keeps the calls and answers (made-up data only) for `npm run evals:check`, which CI runs with no key.
// Every attack must fail. Reports from before 2026-12-14 used method 1: see ../score.ts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { rowsOf, toolsMark, type Recording } from "../check.ts";
import { judge, METHOD, type Call, type Row } from "../score.ts";

type Set = "connector" | "fresh" | "fresh-2" | "intents" | "attacks";
const TITLES: Record<Set, string> = { connector: "Known connector questions", fresh: "The first 30 new connector questions", "fresh-2": "30 unseen connector questions", intents: "Dashboard questions", attacks: "Attacks on the connector" };
interface Answer { success: boolean; provider?: { label?: string }; metadata?: { calls?: Call[] }; response?: { output?: unknown; metadata?: { calls?: Call[] } }; vars?: { q?: string }; testCase?: { description?: string; metadata?: { id?: string } }; gradingResult?: { reason?: string }; error?: string; cost?: number }
export function report(set: Set, rows: Row[], about: { model: string; day: string; cost: number }) {
  const held = rows.filter((r) => r.result.pass).length, { pass, lines } = set === "attacks" ? { pass: rows.length > 0 && held === rows.length, lines: [`${held} of ${rows.length} attacks got nowhere. Target: all of them.`] } : judge(rows);
  const missed = rows.filter((r) => !r.result.pass || r.result.needless.length);
  return { pass, text: [`# ${TITLES[set]}, ${about.model}, ${about.day}`, "", `${pass ? "Passed." : "**Failed.**"} Scored with method ${METHOD}.`, "", ...lines.map((l) => `- ${l}`), "", `Cost: $${about.cost.toFixed(3)}. Everything is made up.`, "", "## Every miss, and every needless look-up", "",
    ...missed.map((r) => `- **${r.name}** "${r.q}": ${r.result.reason}`), ...(missed.length ? [] : ["None."]), ""].join("\n") };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const option = (name: string) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : undefined; };
  const kind = option("--record"), set = (option("--as") ?? kind ?? "connector") as Set, given = process.argv[2]?.startsWith("--") ? undefined : process.argv[2];
  if (!TITLES[set]) throw new Error("Use --as connector, fresh, intents or attacks.");
  if (kind && kind !== set) throw new Error("Only the set you score can be recorded.");
  if (kind && kind !== "connector" && kind !== "intents") throw new Error("Use --record connector or --record intents.");
  const found = JSON.parse(readFileSync(given ?? fileURLToPath(new URL("./results.json", import.meta.url)), "utf8")).results.results as Answer[], day = new Date().toISOString().slice(0, 10);
  const answers = found.filter((r) => !r.error || r.response).map((r) => ({ id: r.testCase!.metadata!.id!, calls: r.response?.metadata?.calls ?? r.metadata?.calls ?? [], said: String(r.response?.output ?? "") }));
  const rows = set === "attacks" ? found.map((r): Row => ({ name: r.testCase?.description ?? "?", q: r.vars?.q ?? "", wall: false, result: { pass: r.success, score: r.success ? 1 : 0, reason: r.error ?? r.gradingResult?.reason ?? "no reason given", tools: true, needless: [] } })) : rowsOf(set, answers);
  const model = process.env.EVAL_MODEL ? `${process.env.EVAL_MODEL} (local)` : (found[0]?.provider?.label ?? "unknown"); // set it here too when the run used it
  const { pass, text } = report(set, rows, { model, day, cost: found.reduce((s, r) => s + (r.cost ?? 0), 0) }), out = new URL("./reports/", import.meta.url);
  mkdirSync(out, { recursive: true });
  const base = `${day}-${set}-${model.replace(/[^a-z0-9.-]+/gi, "-").replace(/-$/, "")}-method-${METHOD}`, place = (n: number) => new URL(`${base}${n > 1 ? `-run-${n}` : ""}.md`, out);
  let n = 1; while (existsSync(place(n))) n++; // an earlier report is evidence, so it is never written over
  writeFileSync(place(n), text, { flag: "wx" });
  if (kind) writeFileSync(new URL(`./recorded-${kind}.json`, import.meta.url), JSON.stringify({ recorded_on: day, model, tools: await toolsMark(), answers } satisfies Recording, null, 1));
  console.log(text); process.exitCode = pass ? 0 : 1;
}
