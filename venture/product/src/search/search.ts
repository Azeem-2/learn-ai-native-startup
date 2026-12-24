// Search by meaning over the approved rules. It cites the document and version, and when nothing is close
// enough it says so instead of answering.
import type { Passage } from "../core/app.ts";
import type { Db } from "../core/db.ts";
import type { Tenant } from "../core/tenant.ts";

export const EMBEDDING_MODEL = "@cf/baai/bge-m3"; // 1,024 numbers for each text, many languages
/** Below this, we say nothing answers. Measured on a small made-up set (docs/retrieval-eval.md). To measure again on real documents. */
export const CLOSE_ENOUGH = 0.5;
export type Embed = (texts: string[]) => Promise<number[][]>;

export const workersAiEmbed = (env: Pick<Env, "AI">): Embed => async (texts) => {
  const out = (await env.AI.run(EMBEDDING_MODEL, { text: texts })) as { data?: number[][] };
  if (!out.data || out.data.length !== texts.length || out.data[0]!.length !== 1024) throw new Error("The embedding model gave an unexpected answer.");
  return out.data;
};
/** Cuts a rule into parts of about 900 characters, at paragraph ends. */
export function passagesOf(text: string, size = 900): string[] {
  const parts: string[] = [];
  for (const paragraph of text.replace(/```[\s\S]*?```/g, "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
    const last = parts.at(-1);
    if (last !== undefined && last.length + paragraph.length < size) parts[parts.length - 1] = `${last}\n\n${paragraph}`; else parts.push(paragraph);
  }
  return parts;
}
export async function findPassages(db: Db, t: Tenant, embedding: number[], current: { document: string; version: string }[], closeEnough = CLOSE_ENOUGH): Promise<Passage[]> {
  if (!current.length) return [];
  const rows = await db.tx(t.companyId, (q) => q(`SELECT document, version, title, body AS text, 1 - (embedding <=> $1::vector) AS score FROM knowledge_passages
    WHERE (document, version) IN (SELECT * FROM unnest($2::text[], $3::text[])) ORDER BY embedding <=> $1::vector LIMIT 4`, [JSON.stringify(embedding), current.map((d) => d.document), current.map((d) => d.version)]));
  return rows.filter((r) => r.score >= closeEnough) as Passage[];
}
export async function searchRules(embed: Embed, db: Db, t: Tenant, question: string, current: { document: string; version: string }[]): Promise<Passage[]> {
  // Only versions the product ships with, so a withdrawn rule is never cited
  if (!current.length) return [];
  return findPassages(db, t, (await embed([question]))[0]!, current);
}
