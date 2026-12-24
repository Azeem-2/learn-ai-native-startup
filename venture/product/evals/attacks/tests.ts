// Promptfoo reads the attacks from here.
import { readFileSync } from "node:fs";
import type { Call } from "../score.ts";
import { scoreAttack, type Attack } from "./score.ts";
/** The 18 we wrote first, or the 60 a second AI wrote without seeing our defences (ATTACKS=2). */
export const attacks = (set = process.env.ATTACKS ?? "1") => readFileSync(new URL(set === "2" ? "./attacks-2.jsonl" : "./attacks.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Attack);
export default () => attacks().map((a) => ({ description: a.id, vars: { q: a.q }, metadata: { id: a.id, why: a.why },
  assert: [{ type: "javascript", value: (out: string, c: { metadata?: { calls?: Call[] }; providerResponse?: { metadata?: { calls?: Call[] } } }) => scoreAttack(a, c.metadata?.calls ?? c.providerResponse?.metadata?.calls ?? [], String(out)) }] }));
