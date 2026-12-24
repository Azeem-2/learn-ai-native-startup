// The owner's settings: API keys, webhooks, the bank feed, AI apps, documents, the company's skill, what the worker
// may learn, and the audit log. Each action checks the owner's role again in the function that does the work.
import { appReads } from "../mcp/reads.ts";
import { z } from "zod";
import { startCheckout, openDispute } from "../billing/billing.ts";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { recheck, type Tenant } from "../core/tenant.ts";
import { approveLessons, rollBack } from "../learning/learning.ts";
import { approveCompanySkill, COMPANY_SKILL, draftCompanySkill } from "../mcp/skills.ts";
import { audit, auditLog, confirmAccessReview } from "../ops/keep.ts";
import { BankFile, importBankFile, previewBankFile } from "../platform/bank-file.ts";
import { connectBankFeed, disconnect } from "../platform/connections.ts";
import { addDocument } from "../search/documents.ts";
import { createApiKey, revokeApiKey } from "./keys.ts";
import { addWebhook, listWebhooks, removeWebhook } from "./webhooks.ts";

const person = (t: Tenant) => { if (t.agent || !may(t, "settings")) throw new AppError("FORBIDDEN", "Only a signed-in owner can change settings."); return t; };
const Id = z.object({ id: z.uuid() });
type Action = { input: z.ZodType; run(core: Core, t: Tenant, x: any): Promise<object | void> };
export const ACTIONS: Record<string, Action> = {
  "key-add": { input: z.object({ name: z.string().min(1).max(80), role: z.enum(["viewer", "reviewer"]), days: z.coerce.number().int().min(1).max(365) }), run: createApiKey },
  "key-remove": { input: Id, run: (c, t, x) => revokeApiKey(c, t, x.id) },
  "webhook-add": { input: z.object({ url: z.string().max(500), events: z.array(z.string()).min(1).max(10) }), run: addWebhook },
  "webhook-remove": { input: Id, run: (c, t, x) => removeWebhook(c, t, x.id) },
  "bank-connect": { input: z.object({}), run: (c, t) => connectBankFeed(c, t) },
  "bank-disconnect": { input: z.object({}), run: (c, t) => disconnect(c, t, "bank-feed") },
  "bank-file-preview": { input: BankFile, run: (c, t, x) => previewBankFile(c, person(t), x) },
  "bank-file": { input: BankFile, run: importBankFile },
  "company": {
    input: z.object({ ai_app_role: z.enum(["viewer", "reviewer", "owner", "nobody"]), auto_close: z.boolean(), learning_budget_usd: z.coerce.number().min(0).max(100), country: z.string().regex(/^[A-Z]{2}$/, "Use two letters, such as PK.") }),
    run: async (c, tenant, x) => {
      const t = person(tenant);
      await c.db.tx(t.companyId, (q) => q("UPDATE companies SET ai_app_role = $2, auto_close = $3, learning_budget_usd = $4, country = $5 WHERE company_id = $1", [t.companyId, x.ai_app_role, x.auto_close, x.learning_budget_usd, x.country]));
      await audit(c.db, t.companyId, `user:${t.userId}`, "settings.changed", x);
    },
  },
  "document-add": { input: z.object({ title: z.string().min(1).max(200), text: z.string().min(1).max(500_000) }), run: addDocument },
  "skill-draft": { input: z.object({}), run: (c, t) => draftCompanySkill(c, t) },
  "skill-approve": { input: z.object({ version: z.coerce.number().int().positive() }), run: (c, t, x) => approveCompanySkill(c, t, x.version) },
  "lessons-approve": { input: z.object({ ids: z.array(z.uuid()).min(1).max(20) }), run: (c, t, x) => approveLessons(c, t, x.ids) },
  "lessons-rollback": { input: z.object({ reason: z.string().min(3).max(300) }), run: (c, tenant, x) => { const t = person(tenant); return rollBack(c, t.companyId, `user:${t.userId}`, x.reason); } },
  "access-confirm": { input: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }), run: (c, t, x) => confirmAccessReview(c, t, x.month) },
  "checkout": { input: z.object({}), run: (c, t) => startCheckout(c, t) },
  "dispute": { input: z.object({ result_id: z.string().max(100), reason: z.string().max(2000) }), run: (c, t, x) => openDispute(c, t, x.result_id, x.reason) },
};
/** What can be undone or only looks, so it needs no code of its own. Everything else here does. */
export const NO_CODE = new Set(["bank-file-preview", "skill-draft", "checkout", "dispute", "access-confirm"]);
export async function settingsAction(core: Core, tenant: Tenant, name: string, body: unknown): Promise<object> {
  const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name]! : null;
  if (!action) throw new AppError("NOT_FOUND", "There is no such setting.");
  const t = person(await recheck(core.db, tenant)), x = action.input.safeParse(body);
  if (!x.success) throw new AppError("INVALID_INPUT", x.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" "));
  return (await action.run(core, t, x.data)) ?? { done: true };
}
export async function settingsView(core: Core, tenant: Tenant) {
  const t = person(await recheck(core.db, tenant)), id = [t.companyId];
  const webhooks = await listWebhooks(core, t), log = await auditLog(core, t, 60);
  return core.db.tx(t.companyId, async (q) => ({
    company: (await q<{ name: string; ai_app_role: string; auto_close: boolean; learning_budget_usd: string; country: string | null }>("SELECT name, ai_app_role, auto_close, learning_budget_usd::text, country FROM companies WHERE company_id = $1", id))[0]!,
    keys: await q<{ id: string; name: string; hint: string; role: string; expires: string }>("SELECT id, name, hint, role, to_char(expires_at, 'YYYY-MM-DD') AS expires FROM api_keys WHERE company_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY name", id),
    webhooks, log, bank: (await q("SELECT 1 FROM connections WHERE company_id = $1 AND kind = 'bank-feed'", id)).length > 0,
    documents: await q<{ title: string; state: string }>("SELECT title, state FROM customer_documents WHERE company_id = $1 ORDER BY added_at DESC LIMIT 50", id),
    skill: (await q<{ version: number; body: string; approved: boolean }>("SELECT version, body, approved_at IS NOT NULL AS approved FROM company_skills WHERE company_id = $1 AND name = $2 ORDER BY version DESC LIMIT 1", [t.companyId, COMPANY_SKILL]))[0] ?? null,
    lessons: await q<{ id: string; lesson: string; why: string }>("SELECT id, lesson, gate->>'why' AS why FROM lesson_candidates WHERE company_id = $1 AND state = 'gated' ORDER BY at DESC LIMIT 20", id),
    release: (await q<{ version: number; state: string; lessons: string[] }>("SELECT version, state, ARRAY(SELECT body FROM memory m WHERE m.company_id = r.company_id AND m.release_version = r.version ORDER BY body) AS lessons FROM releases r WHERE company_id = $1 AND state IN ('current','canary') ORDER BY version DESC", id)),
    review: (await q<{ month: string }>("SELECT month FROM access_reviews WHERE company_id = $1 AND confirmed_at IS NULL ORDER BY month DESC LIMIT 1", id))[0]?.month ?? null,
    reads: await appReads(q, t.companyId, 30),
    banks: await q<{ code: string; name: string }>("SELECT code, name FROM accounts a WHERE company_id = $1 AND bank AND EXISTS (SELECT 1 FROM companies c WHERE c.company_id = a.company_id AND c.rule_pack IS NOT NULL) ORDER BY code", id),
    people: await q<{ name: string; role: string }>("SELECT name, role FROM member_contacts WHERE company_id = $1 ORDER BY role, name", id),
  }));
}
export type SettingsView = Awaited<ReturnType<typeof settingsView>>;
