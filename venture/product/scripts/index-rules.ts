// Puts the rules the product ships with into search. It reads src/ksor/rules.generated.json, which holds only
// what `ksor build` admitted, so a draft can't be found. Old versions are removed in the same transaction.
//   INDEXER_DATABASE_URL=... CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... node scripts/index-rules.ts
// It calls the embedding model, which costs a little: ask the founder first.
import { fileURLToPath } from "node:url";
import pg from "pg";
import { RuleSet, type RuleDocument } from "../src/ksor/rules.ts";
import { EMBEDDING_MODEL, passagesOf, type Embed } from "../src/search/search.ts";

type Run = (sql: string, values?: unknown[]) => Promise<unknown>;
export async function indexRules(run: Run, embed: Embed, documents: RuleDocument[]): Promise<number> {
  const rows = documents.flatMap((d) => passagesOf(d.text).map((body, part) => ({ ...d, part, body })));
  const vectors: number[][] = [];
  for (let i = 0; i < rows.length; i += 50) vectors.push(...(await embed(rows.slice(i, i + 50).map((r) => r.body)))); // before the transaction, so it stays short
  await run("BEGIN");
  try {
    await run("SET LOCAL ROLE knowledge_indexer");
    await run("DELETE FROM knowledge_passages");
    for (const [i, r] of rows.entries()) await run("INSERT INTO knowledge_passages (document, version, part, title, body, model, embedding) VALUES ($1,$2,$3,$4,$5,$6,$7::vector)", [r.document, r.version, r.part, r.title, r.body, EMBEDDING_MODEL, JSON.stringify(vectors[i])]);
    await run("COMMIT");
  } catch (error) { await run("ROLLBACK"); throw error; }
  return rows.length;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { INDEXER_DATABASE_URL, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN } = process.env;
  const { default: shipped } = await import("../src/ksor/rules.generated.json", { with: { type: "json" } }), documents = RuleSet.parse(shipped).documents;
  if (!documents.length) { console.log("No rule has been admitted yet, so there is nothing to index. The expert approves rules in venture/ksor/ first (step 8)."); process.exit(0); }
  if (!INDEXER_DATABASE_URL || !CLOUDFLARE_ACCOUNT_ID || !CLOUDFLARE_API_TOKEN) throw new Error("Set INDEXER_DATABASE_URL, CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in this terminal first.");
  const embed: Embed = async (text) => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${EMBEDDING_MODEL}`, { method: "POST", headers: { authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` }, body: JSON.stringify({ text }) });
    if (!r.ok) throw new Error(`The embedding model answered ${r.status}.`);
    return ((await r.json()) as { result: { data: number[][] } }).result.data;
  };
  const client = new pg.Client({ connectionString: INDEXER_DATABASE_URL });
  await client.connect();
  try { console.log(`${await indexRules((q, v) => client.query(q, v), embed, documents)} passages indexed from ${documents.length} documents.`); } finally { await client.end(); }
}
