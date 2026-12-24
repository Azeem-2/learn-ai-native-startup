// A customer's own documents: kept, cut into passages with line numbers, and searched by meaning and by words.
// Every result says which document and lines it comes from. When nothing is close enough, it says so.
import type { Core } from "../core/app.ts";
import { requirePaid } from "../billing/plans.ts";
import { AppError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import { may } from "../core/roles.ts";
import { recheck, systemTenant, type Tenant } from "../core/tenant.ts";
import { protect } from "../privacy/privacy.ts";
import { CLOSE_ENOUGH, EMBEDDING_MODEL } from "./search.ts";

export const MAX_DOCUMENT = 500_000; // characters of plain text
export interface Piece { from: number; to: number; body: string }

/** Cuts text into passages of whole lines, about 450 characters each, and remembers the line numbers. */
export function piecesOf(text: string, size = 450): Piece[] {
  const pieces: Piece[] = [];
  let open: Piece | null = null;
  text.split(/\r?\n/).forEach((line, i) => {
    const n = i + 1, add = line.slice(0, 4000);
    if (open && (open.body.length + add.length > size || (!add.trim() && open.body.length > size / 3))) { pieces.push(open); open = null; }
    if (!add.trim() && !open) return;
    open = open ? { from: open.from, to: n, body: `${open.body}\n${add}` } : { from: n, to: n, body: add };
  });
  if (open) pieces.push(open);
  return pieces.map((p) => ({ ...p, body: p.body.trimEnd() }));
}
/** Keeps a document and starts its indexing. The same text added twice is one document. */
export async function addDocument(core: Core, tenant: Tenant, x: { title: string; text: string }): Promise<{ id: string; state: string }> {
  const t = await recheck(core.db, tenant);
  if (!may(t, "add_document")) throw new AppError("FORBIDDEN", `A ${t.role} can't add documents. Ask the company's owner.`);
  const title = x.title.trim().slice(0, 200);
  if (!title || !x.text.trim() || x.text.length > MAX_DOCUMENT) throw new AppError("INVALID_INPUT", "Give a title and a text document of up to 500,000 characters.");
  await requirePaid(core.db, t.companyId, core.baseUrl);
  const hash = await sha256(x.text), key = `company/${t.companyId}/documents/${hash}.txt`;
  await core.files.put(key, new TextEncoder().encode(x.text), "text/plain; charset=utf-8");
  const row = await core.db.tx(t.companyId, async (q) => {
    const [made] = await q("INSERT INTO customer_documents (company_id, title, sha256, object_key, added_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (company_id, sha256) DO NOTHING RETURNING id, state", [t.companyId, title, hash, key, t.userId]);
    return made ?? (await q("SELECT id, state FROM customer_documents WHERE company_id = $1 AND sha256 = $2", [t.companyId, hash]))[0]!;
  });
  if (row.state !== "ready") await core.startIngest(t.companyId, row.id);
  return { id: row.id, state: row.state };
}
/** Indexes one document. Run again after a crash, it adds nothing twice. Personal data is handled before anything is stored or embedded. */
export async function ingest(core: Core, companyId: string, documentId: string): Promise<{ passages: number }> {
  const t = await systemTenant(core.db, companyId, "ingest");
  const [doc] = await core.db.tx(t.companyId, (q) => q("SELECT object_key, state FROM customer_documents WHERE company_id = $1 AND id = $2", [companyId, documentId]));
  const file = doc && (await core.files.get(doc.object_key));
  if (!doc || !file) throw new AppError("NOT_FOUND", "There is no such document.");
  const pieces = piecesOf(new TextDecoder().decode(file.body));
  for (let i = 0; i < pieces.length; i += 20) {
    const batch = await Promise.all(pieces.slice(i, i + 20).map(async (p) => ({ ...p, body: (await protect(core, companyId, "search-index", p.body)).text })));
    const vectors = await core.embed(batch.map((p) => p.body));
    await core.db.tx(companyId, async (q) => { for (const [j, p] of batch.entries()) await q("INSERT INTO passages (company_id, document_id, part, line_from, line_to, body, model, embedding) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::vector) ON CONFLICT DO NOTHING", [companyId, documentId, i + j, p.from, p.to, p.body, EMBEDDING_MODEL, JSON.stringify(vectors[j])]); });
  }
  await core.db.tx(companyId, (q) => q("UPDATE customer_documents SET state = 'ready' WHERE company_id = $1 AND id = $2", [companyId, documentId]));
  return { passages: pieces.length };
}
export interface Found { document: string; title: string; lines: string; quote: string; score: number }
/** By meaning and by words together. Words only change the order: a passage must still be close enough in meaning. */
export async function searchDocuments(core: Core, tenant: Tenant, question: string, closeEnough = CLOSE_ENOUGH): Promise<Found[]> {
  const t = await recheck(core.db, tenant);
  if (!may(t, "search_documents")) throw new AppError("FORBIDDEN", "You can't search here.");
  const [any] = await core.db.tx(t.companyId, (q) => q("SELECT 1 FROM passages WHERE company_id = $1 LIMIT 1", [t.companyId]));
  if (!any) return []; // nothing to search, so nothing to pay for
  const [vector] = await core.embed([(await protect(core, t.companyId, "search-index", question)).text]);
  const rows = await core.db.tx(t.companyId, (q) => q(`SELECT p.document_id, d.title, p.line_from, p.line_to, p.body, 1 - (p.embedding <=> $2::vector) AS score, ts_rank(p.words, plainto_tsquery('simple', $3)) AS words
    FROM passages p JOIN customer_documents d ON d.company_id = p.company_id AND d.id = p.document_id WHERE p.company_id = $1 AND d.state = 'ready' ORDER BY p.embedding <=> $2::vector LIMIT 12`, [t.companyId, JSON.stringify(vector), question]));
  return rows.filter((r) => r.score >= closeEnough).sort((a, b) => b.score + Math.min(0.1, b.words) - a.score - Math.min(0.1, a.words)).slice(0, 4)
    .map((r) => ({ document: r.document_id, title: r.title, lines: r.line_from === r.line_to ? `${r.line_from}` : `${r.line_from}-${r.line_to}`, quote: String(r.body).slice(0, 600), score: r.score }));
}
