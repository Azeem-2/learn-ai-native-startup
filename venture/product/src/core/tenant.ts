// Who is asking, for which company, in which role. Every door builds one of these from a verified
// sign-in, and nothing else may. No tool, route or prompt takes a company ID as input.
import { AppError } from "./errors.ts";
import type { Authority } from "../accounting/authority.ts";
import type { Db } from "./db.ts";

export const ROLES = ["viewer", "reviewer", "owner"] as const;
export type Role = (typeof ROLES)[number];
export type Door = "api" | "mcp" | "whatsapp" | "link" | "worker" | "workflow" | "site";

declare const verified: unique symbol;
export interface Tenant {
  readonly [verified]: true; // only resolveTenant and systemTenant can make one
  readonly companyId: string;
  /** As its owner wrote it. Every answer names the company, so its figures never pass for another's. */
  readonly companyName: string;
  /** Two letters, or null. A rule for one country applies only to a company in it. */
  readonly country: string | null;
  /** The accountant's rule pack this company uses, or null. */
  readonly pack: string | null;
  /** The written authority this person holds to approve, for a company with a rule pack. Being a reviewer isn't enough there. */
  readonly authority: Authority | null;
  /** Rules stopped for this company, until someone lifts it. */
  readonly suspended: readonly string[];
  readonly userId: string;
  readonly role: Role;
  readonly door: Door;
  /** The worker's name when an AI Worker is acting for this person. Null when the person acts directly. */
  readonly agent: string | null;
  readonly correlationId: string;
}

interface Row { role: Role; name: string | null; country: string | null; pack: string | null; suspended: readonly string[] | null; authority: Authority | null }
const NONE: readonly string[] = [];
const COMPANY = "c.name, c.country, c.rule_pack AS pack, (SELECT json_agg(s.document) FROM rule_suspensions s WHERE s.company_id = $1 AND s.lifted_at IS NULL) AS suspended";
/** Takes a user and company that a sign-in has already proved, and re-checks the membership in the database. */
export async function resolveTenant(db: Db, claim: { userId: string; companyId: string; door: Door; agent?: string | null; correlationId?: string }): Promise<Tenant> {
  const [row] = await db.tx(claim.companyId, (q) => q<Row>(`SELECT m.role, ${COMPANY}, (SELECT json_build_object('kind', a.kind, 'mayLock', a.may_lock) FROM review_authorities a WHERE a.company_id = $1 AND a.user_id = $2 AND has_authority($1, $2, false, a.kind = 'partner')
      AND a.ended_at IS NULL AND a.valid_from <= current_date AND (a.valid_until IS NULL OR a.valid_until >= current_date) ORDER BY a.kind DESC, a.may_lock DESC LIMIT 1) AS authority
    FROM memberships m LEFT JOIN companies c ON c.company_id = $1 WHERE m.company_id = $1 AND m.user_id = $2`, [claim.companyId, claim.userId]));
  if (!row) throw new AppError("FORBIDDEN", "You are not a member of this company. Ask its owner for an invitation.");
  return { companyId: claim.companyId, companyName: row.name ?? "", country: row.country ?? null, pack: row.pack ?? null, authority: row.pack ? (row.authority ?? null) : null, suspended: row.suspended ?? NONE, userId: claim.userId, role: row.role, door: claim.door, agent: claim.agent ?? null, correlationId: claim.correlationId ?? crypto.randomUUID() } as Tenant;
}

/** A scheduled job, a Workflow or a verified web event, for one company. It is never a person, so it can never approve. */
export async function systemTenant(db: Db, companyId: string, job: string, correlationId: string = crypto.randomUUID()): Promise<Tenant> {
  const [row] = await db.tx(companyId, (q) => q<Row>(`SELECT ${COMPANY} FROM companies c WHERE company_id = $1`, [companyId]));
  if (!row) throw new AppError("NOT_FOUND", "There is no such company.");
  return { companyId, companyName: row.name ?? "", country: row.country, pack: row.pack, authority: null, suspended: row.suspended ?? NONE, userId: `system:${job}`, role: "viewer", door: "workflow", agent: null, correlationId } as Tenant;
}
export const isSystem = (t: Tenant) => t.userId.startsWith("system:");

/** The same person, with an AI Worker acting for them. It never gains a right the person lacks. */
export const asAgent = (tenant: Tenant, agent: string): Tenant => ({ ...tenant, agent });

/** Checks again, for work that started earlier. A person removed or demoted since then loses the right at once. */
export const recheck = (db: Db, t: Tenant) => isSystem(t) ? systemTenant(db, t.companyId, t.userId.slice(7), t.correlationId) : resolveTenant(db, { userId: t.userId, companyId: t.companyId, door: t.door, agent: t.agent, correlationId: t.correlationId });

export const principalOf = (t: Tenant) => (t.agent ? `agent:${t.agent}` : isSystem(t) ? t.userId : `user:${t.userId}`);

export function requireRole(tenant: Tenant, needed: Role): void {
  if (ROLES.indexOf(tenant.role) < ROLES.indexOf(needed))
    throw new AppError("FORBIDDEN", `This needs the ${needed} role, and you are a ${tenant.role}. Ask the company's owner.`);
}
