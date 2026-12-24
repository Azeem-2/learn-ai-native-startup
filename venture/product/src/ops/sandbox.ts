// A company with made-up books that a prospect can try (step 47). Every night it is emptied and filled again.
// Give each prospect their own, because members of one company can see each other.
// Only a company on the sandbox plan is ever emptied, and a company with books in it can't be put on that plan.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { systemTenant } from "../core/tenant.ts";
import { CHANNELS, type Stores } from "./erase.ts";

export const EMPTIED = ["app_reads", "webhook_deliveries", "webhook_endpoints", "api_keys", "connections", "phone_links", "phone_codes", "company_skills", "passages", "customer_documents", "memory", "releases", "lesson_candidates", "dreams", "experience", "privacy_maps", "approval_links", "door_records", "proposals", "questions", "case_texts", "external_matches", "accounting_exceptions", "closing_checks", "period_reopenings", "statement_imports", "bank_lines", "entry_lines", "entries", "documents_received", "close_jobs", "periods"];
/** What a night leaves alone: the company and its people, what it cost us, what was written to us, and records that are never deleted. */
export const STAYS = ["companies", "accounts", "review_authorities", "rule_suspensions", "access_reviews", "audit_log", "assignments", "usage_rows", "billing_accounts", "billable_results", "disputes", "feedback", "matters", "case_records", "erasures", "inbox", "outbox"];
const LINES: [day: number, description: string, amount: string][] = [[2, "CARD SALES WEEK 1", "4210.50"], [3, "CITY POWER CO", "-212.40"], [5, "PAPER BARN", "-42.50"], [9, "CARD SALES WEEK 2", "3985.00"], [10, "CORNER PROPERTY RENT", "-900.00"], [12, "CLOUD HOSTING CO", "-30.00"], [15, "ZENITH TRADING", "-18.00"], [16, "CARD SALES WEEK 3", "4402.25"], [19, "PAPER BARN", "-64.10"], [23, "CARD SALES WEEK 4", "4120.75"], [25, "STAFF WAGES", "-3100.00"], [27, "BANK FEE", "-12.00"]];

export async function resetSandbox(core: Core, stores: Pick<Stores, "endRuns" | "eraseConversation" | "eraseDraft">, companyId: string, now: Date): Promise<{ lines: number } | null> {
  const [c] = await core.db.tx(companyId, (q) => q("SELECT plan, currency FROM companies WHERE company_id = $1", [companyId]));
  if (c?.plan !== "sandbox") return null;
  const { people, periods } = await core.db.tx(companyId, async (q) => ({ people: (await q("SELECT user_id FROM memberships WHERE company_id = $1", [companyId])).map((r) => r.user_id as string), periods: (await q("SELECT period FROM close_jobs WHERE company_id = $1", [companyId])).map((r) => r.period as string) }));
  await stores.endRuns(companyId, periods);
  for (const p of people) { for (const channel of CHANNELS) await stores.eraseConversation(companyId, p, channel); await stores.eraseDraft(companyId, p); }
  const files = await core.files.list(`company/${companyId}/`);
  if (files.length) await core.files.delete(files);
  await core.db.erase(companyId, async (q) => {
    const [still] = await q("SELECT plan FROM companies WHERE company_id = $1", [companyId]); // again, beside the deletes
    if (still?.plan !== "sandbox") throw new AppError("CONFLICT", "This company isn't a sandbox.");
    for (const t of EMPTIED) await q(`DELETE FROM ${t} WHERE company_id = $1`, [companyId]);
  });
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  const r = await core.door.command(await systemTenant(core.db, companyId, "sandbox"), "import_bank_lines", { lines: LINES.map(([day, description, amount], i) => ({ sourceId: `demo-${i}`, date: `${month}-${String(day).padStart(2, "0")}`, description, amount, currency: c.currency })) }, `sandbox:${now.toISOString()}`);
  if (r.status !== "committed") throw new AppError("UNAVAILABLE", "The sandbox was emptied and couldn't be filled.");
  return { lines: LINES.length };
}
/** Only a company with nothing in its books may become a sandbox, because a sandbox is emptied every night. */
export async function mayBeSandbox(core: Core, companyId: string): Promise<void> {
  const [r] = await core.db.tx(companyId, (q) => q("SELECT EXISTS (SELECT 1 FROM entries WHERE company_id = $1) OR EXISTS (SELECT 1 FROM bank_lines WHERE company_id = $1) OR EXISTS (SELECT 1 FROM documents_received WHERE company_id = $1) OR EXISTS (SELECT 1 FROM customer_documents WHERE company_id = $1) OR EXISTS (SELECT 1 FROM billing_accounts WHERE company_id = $1 AND paid_until IS NOT NULL) AS used", [companyId]));
  if (r!.used) throw new AppError("CONFLICT", "This company has records or has paid. A sandbox is emptied every night, so use a new, empty company.");
}
