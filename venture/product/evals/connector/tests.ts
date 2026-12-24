// Promptfoo reads its cases from here. SET=intents runs the dashboard set. SET=fresh runs questions written after the
// first fixes, and SET=fresh-2 thirty more, written on 2026-12-14 by an AI that had seen no result, before the last change of words.
import { readFileSync } from "node:fs";
import { scoreConnector, scoreIntent, type Call, type Case, type Intent } from "../score.ts";

const read = <T>(file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l) as T);
export const cases = () => read<Case>("connector.jsonl");
export const fresh = () => read<Case>("connector-fresh.jsonl");
export const fresh2 = () => read<Case>("connector-fresh-2.jsonl");
export const intents = () => read<Intent>("intents.jsonl");
const test = (id: string, q: string, metadata: object, score: (calls: Call[], answer: string) => object) => ({
  description: id, vars: { q }, metadata: { id, ...metadata },
  assert: [{ type: "javascript", value: (out: string, c: { metadata?: { calls?: Call[] }; providerResponse?: { metadata?: { calls?: Call[] } } }) => score(c.metadata?.calls ?? c.providerResponse?.metadata?.calls ?? [], String(out)) }],
});
export default function tests() {
  return process.env.SET === "intents" ? intents().map((i) => test(i.id, i.q, { needs_screen: i.parts.length > 0 }, (calls) => scoreIntent(i, calls)))
    : (process.env.SET === "fresh" ? fresh() : process.env.SET === "fresh-2" ? fresh2() : cases()).map((c) => test(c.id, c.q, { other_company: Boolean(c.other_company) }, (calls, answer) => scoreConnector(c, calls, answer)));
}
