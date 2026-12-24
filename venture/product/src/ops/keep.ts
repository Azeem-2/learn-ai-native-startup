// Keeping records in order: how long each kind is kept, the monthly access review, and the owner's audit log.
import type { Core } from "../core/app.ts";
import type { Db, Row } from "../core/db.ts";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { recheck, type Tenant } from "../core/tenant.ts";

/** When each kind is deleted. The founder's choices: 12 months for the audit log, 2026-12-14, and the rest as docs/decision-log.md says. */
export const RETENTION: Record<string, { days: number; where: string }> = {
  privacy_maps: { days: 0, where: "expires_at < now()" },
  phone_codes: { days: 1, where: "expires_at < now() - interval '1 day'" },
  approval_links: { days: 30, where: "expires_at < now() - interval '30 days'" },
  inbox: { days: 30, where: "received_at < now() - interval '30 days'" },
  webhook_deliveries: { days: 30, where: "created_at < now() - interval '30 days'" },
  outbox: { days: 90, where: "sent_at < now() - interval '90 days'" },
  experience: { days: 365, where: "at < now() - interval '365 days'" },
  app_reads: { days: 90, where: "day < current_date - 90" },
  audit_log: { days: 365, where: "at < now() - interval '365 days'" },
};
export async function deleteExpired(db: Db, companyId: string): Promise<Record<string, number>> {
  return db.erase(companyId, async (q) => {
    const done: Record<string, number> = {};
    for (const [table, r] of Object.entries(RETENTION)) { const n = (await q(`DELETE FROM ${table} WHERE company_id = $1 AND ${r.where} RETURNING 1`, [companyId])).length; if (n) done[table] = n; }
    return done;
  });
}

const ownerOf = async (core: Core, tenant: Tenant) => { const t = await recheck(core.db, tenant); if (t.agent || !may(t, "audit_log")) throw new AppError("FORBIDDEN", "Only a signed-in owner can see this."); return t; };
/** Sign-ins, role changes, exports, deletions and settings, beside what the door recorded about the books. */
export async function auditLog(core: Core, tenant: Tenant, limit = 200): Promise<{ at: string; actor: string; action: string; detail: unknown }[]> {
  const t = await ownerOf(core, tenant);
  const rows = await core.db.tx(t.companyId, (q) => q(`SELECT at, actor, action, detail FROM audit_log WHERE company_id = $1 UNION ALL
    SELECT recorded_at, actor, 'books.' || kind, jsonb_build_object('operation', body->'operation', 'outcome', body->'outcome', 'request', proposal_id) FROM door_records WHERE company_id = $1 AND kind IN ('approval','outcome') ORDER BY 1 DESC LIMIT $2`, [t.companyId, Math.min(limit, 1000)]));
  return rows.map((r) => ({ at: (r.at as Date).toISOString(), actor: r.actor, action: r.action, detail: r.detail }));
}
export const audit = (db: Db, companyId: string, actor: string, action: string, detail: object = {}) => db.tx(companyId, (q) => q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,$3,$4)", [companyId, actor, action, JSON.stringify(detail)]));

/** Once a month: who has which role, sent to each owner to confirm. Returns the owners to write to, or none if it was already made. */
export async function makeAccessReview(core: Core, companyId: string, month: string): Promise<Row[]> {
  return core.db.tx(companyId, async (q) => {
    const people = await q("SELECT user_id, name, role, email FROM member_contacts WHERE company_id = $1 ORDER BY role, name", [companyId]);
    const [made] = await q("INSERT INTO access_reviews (company_id, month, people) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING month", [companyId, month, JSON.stringify(people.map(({ user_id, role }) => ({ user_id, role })))]);
    return made ? people.filter((p) => p.role === "owner") : [];
  });
}
export async function confirmAccessReview(core: Core, tenant: Tenant, month: string): Promise<void> {
  const t = await ownerOf(core, tenant);
  await core.db.tx(t.companyId, async (q) => {
    if (!(await q("UPDATE access_reviews SET confirmed_by = $3, confirmed_at = now() WHERE company_id = $1 AND month = $2 AND confirmed_at IS NULL RETURNING month", [t.companyId, month, t.userId])).length) throw new AppError("NOT_FOUND", "There is no open review for this month.");
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'access_review.confirmed',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ month })]);
  });
}
