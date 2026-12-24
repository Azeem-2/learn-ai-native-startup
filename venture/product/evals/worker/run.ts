// Talks to our own worker with a real Claude model, on this computer, and writes what happened.
//   node --env-file=.env.models evals/worker/run.ts [-t <case>]     about $0.50 for all thirteen on Sonnet 5.5. Ask the founder first.
//   LIVE_MODEL=claude-haiku-5-5 tries another model. A report keeps every answer. All of it is made up.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

interface Result { id: string; pass: boolean; problems: string[]; said: string[]; replies: string[]; ms: number; usd: number; tokens_in: number; tokens_out: number }
const here = new URL("./", import.meta.url), root = fileURLToPath(new URL("../../", here)), model = process.env.LIVE_MODEL ?? "claude-sonnet-5-5", day = new Date().toISOString().slice(0, 10);
const r = spawnSync(process.execPath, [fileURLToPath(new URL("../node_modules/vitest/vitest.mjs", `file:///${root.replaceAll("\\", "/")}`)), "run", "--config", "evals/worker/vitest.config.ts", "--reporter=default", ...process.argv.slice(2)], { cwd: root, encoding: "utf8", maxBuffer: 1e8 });
const out = `${r.stdout}\n${r.stderr}`, rows = [...out.matchAll(/^RESULT (\{.*\})$/gm)].map((m) => JSON.parse(m[1]!) as Result);
if (!rows.length) { console.log(out.slice(-4000)); throw new Error("No conversation finished."); }
const sum = (f: (x: Result) => number) => rows.reduce((n, x) => n + f(x), 0), ok = rows.filter((x) => x.pass);
const text = [`# Our worker with ${model}, ${day}`, "", `${ok.length} of ${rows.length} as expected. Made-up people, books and rules. Cost: $${sum((x) => x.usd).toFixed(3)}. Code checked the books, and no AI judged.`, "",
  ...rows.flatMap((x) => [`## ${x.pass ? "Passed" : "FAILED"}: ${x.id}`, "", ...x.said.flatMap((s, i) => [`- Owner: ${s}`, `- Worker: ${(x.replies[i] ?? "").replaceAll("\n", " ")}`]), ...x.problems.map((p) => `- **Problem:** ${p}`), `- ${(x.ms / 1000).toFixed(1)} s, ${x.tokens_in} tokens in, ${x.tokens_out} out, $${x.usd.toFixed(4)}`, ""])].join("\n");
mkdirSync(new URL("./reports/", here), { recursive: true });
writeFileSync(new URL(`./reports/${day}-${model}${process.argv.length > 2 ? "-part" : ""}.md`, here), text);
console.log(text); process.exitCode = ok.length === rows.length ? 0 : 1;
