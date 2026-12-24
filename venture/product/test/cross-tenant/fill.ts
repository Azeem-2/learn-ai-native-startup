// Puts a marked row for one company in every table there is, so the attacks below have something to find.
// A new table makes the first test fail until someone adds it here.
import { admin, type Shop } from "../support/seed.ts";

export const tables = async () => (await admin<{ name: string }>(`SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'company_id' WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1`)).map((t) => t.name);
export async function countsOf(company: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of await tables()) out[t] = (await admin<{ n: number }>(`SELECT count(*)::int AS n FROM ${t} WHERE company_id = $1`, [company]))[0]!.n;
  return out;
}

export interface Marked { mark: string; phoneHash: string; ids: Record<"entry" | "bankLine" | "question" | "proposal" | "document" | "endpoint" | "receipt" | "record" | "lesson", string>; period: string }
export async function fillEverything(shop: Shop): Promise<Marked> {
  const c = shop.id, mark = `MARK${crypto.randomUUID().replaceAll("-", "")}`, hash = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", ""), period = "2026-03", owner = shop.people.owner;
  const ids = { entry: "", bankLine: "", question: "", proposal: "", document: "", endpoint: "", receipt: hash(), record: "", lesson: "" }, phoneHash = hash();
  const put = async (table: string, row: Record<string, unknown>, returning = "company_id") => {
    const cols = ["company_id", ...Object.keys(row)], values = [c, ...Object.values(row).map((v) => (v && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v))];
    return (await admin(`INSERT INTO ${table} (${cols.join()}) VALUES (${cols.map((_x, i) => `$${i + 1}`).join()}) RETURNING ${returning}`, values))[0]![returning] as string;
  };
  const vector = `[${[1, ...new Array(1023).fill(0)].join()}]`, later = "2100-01-01";
  await admin("UPDATE accounts SET name = $2 WHERE company_id = $1 AND code = '6200'", [c, `${mark} account`]);
  await put("periods", { period });
  const receipt = await put("documents_received", { object_key: `company/${c}/receipts/${ids.receipt}`, sha256: ids.receipt, content_type: "image/png" }, "id");
  ids.entry = await put("entries", { entry_date: "2026-03-04", memo: `${mark} memo`, counterparty: `${mark} supplier`, document_id: receipt, idempotency_key: `${mark}-1` }, "id");
  await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,'6100',987.65,'USD'), ($1,$2,2,'1000',-987.65,'USD')", [c, ids.entry]);
  ids.bankLine = await put("bank_lines", { source_id: mark, line_date: "2026-03-05", description: `${mark} bank line`, amount: "-987.65", currency: "USD" }, "id");
  await put("external_matches", { bank_line_id: ids.bankLine, match_key: mark });
  ids.question = await put("questions", { period, bank_line_id: ids.bankLine, question: `${mark} question?` }, "id");
  ids.proposal = await put("proposals", { operation: "post_entry", payload: { memo: mark }, payload_hash: hash(), principal: `user:${owner}`, idempotency_key: mark, state: "PENDING_APPROVAL", correlation_id: mark, expires_at: later }, "id");
  await put("door_records", { proposal_id: ids.proposal, kind: "decision", actor: `user:${owner}`, body: { memo: mark }, correlation_id: mark });
  await put("approval_links", { token_hash: hash(), proposal_id: ids.proposal, reviewer_id: shop.people.reviewer, expires_at: later });
  await put("matters", { id: `close:${period}`, kind: "close" });
  ids.record = await put("case_records", { matter_id: `close:${period}`, kind: "claim", topic: "status", origin: "reported", source: `user:${owner}`, true_at: "2026-03-05" }, "id");
  await put("case_texts", { record_id: ids.record, body: `${mark} case text` });
  await put("outbox", { topic: "owner.question", body: { text: mark }, correlation_id: mark });
  await put("inbox", { source: "bank", event_id: mark });
  await put("usage_rows", { key: mark, job_id: mark, correlation_id: mark, kind: "conversation", worker: "bookkeeper@1" });
  await put("audit_log", { actor: `user:${owner}`, action: "setting.changed", detail: { to: mark } });
  await put("phone_links", { user_id: owner, phone_hash: phoneHash, phone: `${mark} phone` });
  await put("phone_codes", { code_hash: hash(), user_id: owner, expires_at: later });
  await put("api_keys", { key_hash: hash(), hint: mark.slice(-4), name: `${mark} key`, role: "viewer", created_by: owner, expires_at: later });
  await put("close_jobs", { period, started_by: owner });
  await put("assignments", { id: mark, worker: "bookkeeper", worker_version: "1", activity: "conversation", person: owner, correlation_id: mark });
  ids.endpoint = await put("webhook_endpoints", { url: `https://${mark.toLowerCase()}.example.com/`, events: ["close.closed"], created_by: owner }, "id");
  await put("webhook_deliveries", { endpoint_id: ids.endpoint, event_id: crypto.randomUUID(), topic: "close.closed" });
  await put("app_reads", { user_id: owner, day: "2026-03-05", reads: 7 });
  await put("connections", { kind: "bank-feed", account_ref: mark, sealed: mark, connected_by: owner });
  await put("privacy_maps", { flow: "conversation", sealed: mark, expires_at: later });
  ids.document = await put("customer_documents", { title: `${mark} contract`, sha256: hash(), object_key: `company/${c}/documents/${mark}`, state: "ready", added_by: owner }, "id");
  await put("passages", { document_id: ids.document, part: 0, line_from: 1, line_to: 1, body: `${mark} clause about rent`, model: "test", embedding: vector });
  await put("company_skills", { name: "company-books", version: 1, body: `${mark} skill`, made_by: owner, approved_by: owner, approved_at: "2026-03-01" });
  await put("access_reviews", { month: period, people: { who: mark } });
  await put("billing_accounts", { customer_ref: mark });
  await put("billable_results", { id: `close:${period}`, accepted_by: shop.people.reviewer, price: "49.00", currency: "USD" });
  await put("disputes", { result_id: `close:${period}`, reason: `${mark} reason`, opened_by: owner });
  await put("feedback", { kind: "bug", body: `${mark} feedback`, role: "owner" });
  await put("experience", { assignment_id: mark, worker: "closer", activity: "categorize", subject: mark, input: `${mark} input`, output: "6100", verdict: "accepted", source: "person", correlation_id: mark });
  await put("dreams", { week: "2026-W10", read_rows: 1, proposed: 1 });
  ids.lesson = await put("lesson_candidates", { week: "2026-W10", lesson: `${mark} lesson`, evidence: [], proposed_by: "small" }, "id");
  await put("releases", { version: 1, manifest: { lessons: [mark] }, made_by: owner, state: "current" });
  await put("memory", { release_version: 1, lesson_id: ids.lesson, body: `${mark} lesson`, embedding: vector, evidence: [] });
  await put("review_authorities", { user_id: shop.people.reviewer, kind: "partner", may_lock: true, evidence_ref: `${mark} letter`, granted_by: "operator:test" });
  await put("rule_suspensions", { document: `${mark}.md`, reason: `${mark} reason`, suspended_by: "operator:test" });
  await put("statement_imports", { account_code: "1000", sha256: hash(), lines: 1, added: 1, first_day: "2026-03-01", last_day: "2026-03-31", imported_by: `${mark} person` });
  await put("accounting_exceptions", { period, kind: "note", rule: "R31", severity: "material", what: `${mark} exception`, subject: mark, raised_by: `user:${owner}` });
  await put("closing_checks", { period, control: 8, state: "confirmed", note: `${mark} check`, checked_by: shop.people.reviewer });
  await put("period_reopenings", { reopen_key: mark, period: "2026-01", was_closed_at: "2026-02-01", reason: `${mark} reopening`, evidence_ref: `${mark} paper` });
  await put("erasures", { scope: "conversation", requested_by: "operator:test", reason: "made up", lines: JSON.stringify([]), not_erased: JSON.stringify([]), verified: true });
  return { mark, phoneHash, ids, period };
}
