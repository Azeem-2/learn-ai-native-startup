// One real run. It costs money, so it needs your key in .env: node --env-file=.env run.ts
import { writeFileSync } from "node:fs";
import { anthropicModel, runWorker, type ModelReply } from "./worker.ts";

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set. Copy .env.example to .env and add your key.");

const task = process.argv[2] ?? "Suggest a category for the bank line 'METRO FLOUR SUPPLY 4,250.00 DR' and say why.";
const model = "claude-sonnet-5-5" as const;
const real = anthropicModel(model, apiKey);
const replies: ModelReply[] = [];
const result = await runWorker(task, async (m) => { const r = await real(m); replies.push(r); return r; }, { model });

writeFileSync("trace.json", JSON.stringify({ recordedAt: new Date().toISOString(), model, task, ...result }, null, 2));
writeFileSync("fixtures/recorded-run.json", JSON.stringify({ synthetic: false, model, replies }, null, 2));
console.log(result);
