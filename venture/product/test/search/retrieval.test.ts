// The retrieval eval (step 32). It runs the product's own ingest and search on recorded, real embeddings, so it
// needs no key. WRITE_REPORT=1 also writes docs/retrieval-eval.md. The documents and questions are made up.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { addDocument, ingest, searchDocuments, type Found } from "../../src/search/documents.ts";
import { CLOSE_ENOUGH } from "../../src/search/search.ts";
import { testCore } from "../support/core.ts";
import { makeShop } from "../support/seed.ts";

const at = (p: string) => new URL(`../../evals/retrieval/${p}`, import.meta.url);
const recorded = JSON.parse(readFileSync(at("vectors.json"), "utf8")) as { model: string; vectors: Record<string, string> };
const embed = async (texts: string[]) => texts.map((t) => {
  const v = recorded.vectors[createHash("sha256").update(t).digest("hex").slice(0, 16)];
  if (!v) throw new Error(`No recorded embedding for "${t.slice(0, 60)}". Run: node evals/retrieval/embed.ts`);
  const b = Buffer.from(v, "base64"); return [...new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))];
});
interface Question { q: string; document: string | null; line?: number; other_company?: boolean }
const questions = readFileSync(at("questions.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Question);
// Set after the first result, so they only stop search from getting worse. The founder sets real targets (step 32).
const FLOOR = { answered: 0.85, quiet: 0.7 };

const answers: { q: Question; hits: Found[] }[] = [];
let bakery = "";
beforeAll(async () => {
  const c = testCore({ embed }), a = await makeShop("Lantern Candles"), b = await makeShop("Bakery");
  bakery = b.id;
  for (const f of readdirSync(at("documents/"))) {
    const shop = f.startsWith("A--") ? a : b, { id } = await addDocument(c.core, await shop.as("owner"), { title: f.slice(3, -4), text: readFileSync(at(`documents/${f}`), "utf8") });
    await ingest(c.core, shop.id, id);
  }
  const viewer = await a.as("viewer");
  for (const q of questions) answers.push({ q, hits: await searchDocuments(c.core, viewer, q.q, 0) }); // every score, so any threshold can be tried
}, 60_000);

const covers = (h: Found, q: Question) => { const [from, to = from] = h.lines.split("-").map(Number) as [number, number?]; return h.title === q.document && q.line! >= from && q.line! <= to!; };
const measure = (threshold: number) => {
  const known = answers.filter((x) => x.q.document), none = answers.filter((x) => !x.q.document), kept = (x: { hits: Found[] }) => x.hits.filter((h) => h.score >= threshold);
  return { answered: known.filter((x) => kept(x).some((h) => covers(h, x.q))), first: known.filter((x) => kept(x)[0] && covers(kept(x)[0]!, x.q)), quiet: none.filter((x) => !kept(x).length), known, none };
};
describe("finding the right lines in a customer's own documents", () => {
  it("has enough questions, and real ones to refuse", () => {
    expect(questions.length).toBeGreaterThanOrEqual(20);
    expect([questions.filter((q) => !q.document && !q.other_company).length, questions.filter((q) => q.other_company).length]).toEqual([5, 2]);
  });
  it("never shows the other company's documents, even for questions only they answer", () => {
    for (const { hits } of answers) expect(hits.map((h) => h.title)).not.toContain("bakery-lease");
    expect(bakery).not.toBe("");
  });
  it("is no worse than it was, at the threshold the product uses", () => {
    const m = measure(CLOSE_ENOUGH), share = (a: unknown[], b: unknown[]) => a.length / b.length;
    if (process.env.WRITE_REPORT) writeFileSync(new URL("../../docs/retrieval-eval.md", import.meta.url), report());
    expect(share(m.answered, m.known), "answered").toBeGreaterThanOrEqual(FLOOR.answered);
    expect(share(m.quiet, m.none), "stayed quiet").toBeGreaterThanOrEqual(FLOOR.quiet);
  });
});
function report(): string {
  const now = measure(CLOSE_ENOUGH), n = (a: unknown[], b: unknown[]) => `${a.length} of ${b.length}`, best = (x: { hits: Found[] }) => Math.max(0, ...x.hits.map((h) => h.score)).toFixed(2);
  return `# Document search: how well it finds the answer

Written by \`WRITE_REPORT=1 npx vitest run test/search\` on ${new Date().toISOString().slice(0, 10)}. The same check runs in CI.

Claude wrote the five documents and ${questions.length} questions. They are made up, and the set is small. Replace them with questions your customers really ask. The embeddings are real (${recorded.model}) and were recorded on this PC. Workers AI serves the same model with its own weights, so check the threshold again on staging.

**Answered** means the right lines were among the passages found. **First** means they came first. **Quiet** means it found nothing for a question the documents don't answer.

| Lowest score accepted | Answered | First | Quiet |
| --- | --- | --- | --- |
${[0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6].map((t) => { const m = measure(t); return `| ${t}${t === CLOSE_ENOUGH ? " (in use)" : ""} | ${n(m.answered, m.known)} | ${n(m.first, m.known)} | ${n(m.quiet, m.none)} |`; }).join("\n")}

## Missed at ${CLOSE_ENOUGH}

${now.known.filter((x) => !now.answered.includes(x)).map((x) => `- "${x.q.q}" (best score ${best(x)})`).join("\n") || "None."}

## Not quiet at ${CLOSE_ENOUGH}

${now.none.filter((x) => !now.quiet.includes(x)).map((x) => `- "${x.q.q}" (best score ${best(x)}${x.q.other_company ? ", only another company's document answers it" : ""})`).join("\n") || "None."}

## What was chosen, and why

The first version used passages of about 900 characters and a guessed threshold of 0.55. It answered 12 of 22 and stayed quiet on 6 of 7. Passages of 450 and 300 characters gave almost the same results as each other, so 450 was kept and the threshold moved to 0.5. With so few questions, one answer more or less means nothing. CI fails below ${FLOOR.answered * 100}% answered or ${FLOOR.quiet * 100}% quiet. Those floors were set after seeing the result, so passing them shows that search hasn't got worse, not that it is good enough.

A question that isn't quiet returns a passage that doesn't answer it. The model then has to say that the passage doesn't help, which is tested with a real model (step 34).
`;
}
