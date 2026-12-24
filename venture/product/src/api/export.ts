// Taking your books with you: one year of entries or bank lines as CSV, and each receipt. For an owner, in person.
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import type { Tenant } from "../core/tenant.ts";
import { audit } from "../ops/keep.ts";

const Year = z.string().regex(/^(19|20|21)\d\d$/), Id = z.uuid();
const KIND: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf" };
/** Text a customer or a bank wrote. A spreadsheet would run a cell that starts like a formula, so those get a mark in front. */
const words = (s: string | null) => quoted(/^\s*[=+\-@\t\r]/.test(s ?? "") ? `'${s}` : s ?? "");
const quoted = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
const csv = (head: string[], rows: string[][]) => "﻿" + [head, ...rows].map((r) => r.join(",")).join("\r\n") + "\r\n"; // the mark tells Excel it is UTF-8
const download = (body: BodyInit, name: string, type: string) => new Response(body, { headers: { "content-type": type, "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });

export async function exportFile(core: Core, t: Tenant, file: string, which: string): Promise<Response> {
  if (t.agent) throw new AppError("FORBIDDEN", "Only a person can take a copy of the books.");
  const ask = <T>(schema: z.ZodType<T>, message: string) => { const x = schema.safeParse(which); if (!x.success) throw new AppError("INVALID_INPUT", message); return x.data; };
  const year = () => { const y = ask(Year, "Give a year, such as 2026."); return { y, range: { from: `${y}-01-01`, to: `${y}-12-31` } }; };
  let made: Response;
  if (file === "books.csv") {
    const { y, range } = year(), { data } = await core.door.read(t, "export", async (p, me) => ({ names: new Map((await p.listAccounts(me)).map((a) => [a.code, a.name])), entries: await p.listEntries(me, range) }));
    made = download(csv(["date", "entry_id", "supplier_or_customer", "note", "account", "account_name", "debit", "credit", "currency", "receipt_id"], data.entries.flatMap((e) => e.lines.map((l) =>
      [e.date, e.id, words(e.counterparty), words(e.memo), words(l.account), words(data.names.get(l.account) ?? ""), l.amount.startsWith("-") ? "" : l.amount, l.amount.startsWith("-") ? l.amount.slice(1) : "", l.currency, e.documentId ?? ""]))), `books-${y}.csv`, "text/csv; charset=utf-8");
  } else if (file === "bank.csv") {
    const { y, range } = year(), { data } = await core.door.read(t, "export", (p, me) => p.listBankLines(me, range));
    made = download(csv(["date", "bank_id", "description", "reference", "amount", "currency", "entry_id"], data.map((l) => [l.date, words(l.sourceId), words(l.description), words(l.reference), l.amount, l.currency, l.entryId ?? ""])), `bank-${y}.csv`, "text/csv; charset=utf-8");
  } else if (file === "questions.csv") { // what the bookkeeper couldn't decide, and what a person said
    const { y } = year(), { data } = await core.door.read(t, "export", (_p, me) => core.db.tx(me.companyId, (q) => q(`SELECT q.period, b.source_id, b.line_date::text AS date, b.description, b.amount::text AS amount, b.currency, q.question, q.suggested_account, q.reason, q.answer, q.answered_by, q.answered_at::text AS answered_at
      FROM questions q LEFT JOIN bank_lines b ON b.company_id = q.company_id AND b.id = q.bank_line_id WHERE q.company_id = $1 AND left(q.period, 4) = $2 ORDER BY q.period, q.asked_at, q.id`, [me.companyId, y])));
    made = download(csv(["month", "bank_id", "date", "description", "amount", "currency", "question", "suggested_account", "why", "answer", "answered_by", "answered_at"], data.map((r) => [r.period, words(r.source_id), r.date ?? "", words(r.description), r.amount ?? "", r.currency ?? "", words(r.question), words(r.suggested_account), words(r.reason), words(r.answer), r.answered_by ?? "", r.answered_at ?? ""])), `questions-${y}.csv`, "text/csv; charset=utf-8");
  } else if (file === "approvals.csv") { // every request a rule sent to a person, and who said what
    const { y } = year(), { data } = await core.door.read(t, "export", (_p, me) => core.db.tx(me.companyId, (q) => q(`SELECT p.id, p.operation, p.state, p.principal, p.on_behalf_of, p.created_at::text AS asked_at, r.body->>'approved_by' AS approved_by, r.recorded_at::text AS approved_at, r.body->>'reasons_shown' AS reasons, p.payload_hash
      FROM proposals p LEFT JOIN door_records r ON r.company_id = p.company_id AND r.proposal_id = p.id AND r.kind = 'approval' WHERE p.company_id = $1 AND extract(year FROM p.created_at AT TIME ZONE 'UTC') = $2::int
        AND (r.id IS NOT NULL OR p.state IN ('PENDING_APPROVAL','REJECTED','EXPIRED')) ORDER BY p.created_at, p.id`, [me.companyId, y])));
    made = download(csv(["request_id", "what", "state", "asked_by", "for", "asked_at", "approved_by", "approved_at", "reasons", "fingerprint"], data.map((r) => [r.id, r.operation, r.state, words(r.principal), r.on_behalf_of ?? "", r.asked_at, r.approved_by ?? "", r.approved_at ?? "", words(r.reasons), r.payload_hash])), `approvals-${y}.csv`, "text/csv; charset=utf-8");
  } else if (file === "receipt") {
    const id = ask(Id, "Give the receipt's ID, from the books file.");
    const { data } = await core.door.read(t, "export", (_p, me) => core.db.tx(me.companyId, (q) => q<{ object_key: string }>("SELECT object_key FROM documents_received WHERE company_id = $1 AND id = $2", [me.companyId, id])));
    const kept = data[0] && (await core.files.get(data[0].object_key));
    if (!kept) throw new AppError("NOT_FOUND", "There is no receipt with that ID.");
    made = download(kept.body as BodyInit, `receipt-${id}.${KIND[kept.contentType] ?? "bin"}`, KIND[kept.contentType] ? kept.contentType : "application/octet-stream");
  } else throw new AppError("NOT_FOUND", "There is no such file.");
  await audit(core.db, t.companyId, `user:${t.userId}`, "books.exported", { file, which });
  return made;
}
