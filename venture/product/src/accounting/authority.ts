// Who may approve for a company with the accountant's rule pack. Being a reviewer isn't enough: an operator writes down the
// authority, with a reference to the signed paper, which stays outside this product. The owner of the books never gets one.
import { z } from "zod";
import type { Db } from "../core/db.ts";
import { AppError } from "../core/errors.ts";
import { audit } from "../ops/keep.ts";

export interface Authority { kind: "partner" | "alternate"; mayLock: boolean }
/** A name for a paper, such as "letter 4", and never what it says or who signed it. */
export const Reference = z.string().trim().min(3).max(120).refine((s) => !/@|\d[\d -]{8,}\d/.test(s), "Give a short name for the paper, with no address, phone or registration number.");
export const Grant = z.object({ user_id: z.string().min(1).max(100), kind: z.enum(["partner", "alternate"]), may_lock: z.boolean().default(false), valid_until: z.iso.date().nullable().default(null), evidence_ref: Reference });

export async function grantAuthority(db: Db, companyId: string, by: string, x: z.infer<typeof Grant>): Promise<{ id: string }> {
  if (x.kind === "alternate" && !x.valid_until) throw new AppError("INVALID_INPUT", "An alternate's authority needs a last day.");
  const id = await db.tx(companyId, async (q) => {
    const [c] = await q("SELECT rule_pack, (SELECT role FROM memberships m WHERE m.company_id = $1 AND m.user_id = $2) AS role FROM companies WHERE company_id = $1", [companyId, x.user_id]);
    if (!c?.rule_pack) throw new AppError("CONFLICT", "This company doesn't use the accountant's rule pack.");
    if (c.role !== "reviewer") throw new AppError("INVALID_INPUT", "Only someone with the reviewer role can hold this. An owner never approves their own books.");
    const [made] = await q<{ id: string }>("INSERT INTO review_authorities (company_id, user_id, kind, may_lock, valid_until, evidence_ref, granted_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id", [companyId, x.user_id, x.kind, x.kind === "partner" || x.may_lock, x.valid_until, x.evidence_ref, by]);
    return made!.id;
  });
  await audit(db, companyId, by, "authority.granted", { id, userId: x.user_id, kind: x.kind, may_lock: x.may_lock, valid_until: x.valid_until, evidence: x.evidence_ref });
  return { id };
}
/** It ends at once: the next thing they try is refused. */
export async function endAuthority(db: Db, companyId: string, by: string, id: string, reason: string): Promise<void> {
  const [done] = await db.tx(companyId, (q) => q("UPDATE review_authorities SET ended_at = now(), ended_by = $3 WHERE company_id = $1 AND id = $2 AND ended_at IS NULL RETURNING user_id", [companyId, id, by]));
  if (!done) throw new AppError("NOT_FOUND", "There is no such authority, or it has ended.");
  await audit(db, companyId, by, "authority.ended", { id, userId: done.user_id, reason });
}
export const listAuthorities = (db: Db, companyId: string) => db.tx(companyId, (q) => q("SELECT id, user_id, kind, may_lock, valid_from, valid_until, evidence_ref, granted_by, granted_at, ended_at FROM review_authorities WHERE company_id = $1 ORDER BY granted_at", [companyId]));
/** The people who may answer now. */
export const holders = async (db: Db, companyId: string, need: "any" | "lock" | "partner" = "any") => (await db.tx(companyId, (q) => q<{ user_id: string }>("SELECT DISTINCT user_id FROM review_authorities WHERE company_id = $1 AND has_authority($1, user_id, $2, $3) ORDER BY 1", [companyId, need === "lock", need === "partner"]))).map((r) => r.user_id);

/** Stops one rule for one company now, with no deploy. The expert withdraws a rule for everyone in the record itself (../ksor). */
export async function suspendRule(db: Db, companyId: string, by: string, document: string, reason: string): Promise<void> {
  await db.tx(companyId, async (q) => { if (!(await q("SELECT 1 FROM rule_suspensions WHERE company_id = $1 AND document = $2 AND lifted_at IS NULL", [companyId, document])).length) await q("INSERT INTO rule_suspensions (company_id, document, reason, suspended_by) VALUES ($1,$2,$3,$4)", [companyId, document, reason, by]); });
  await audit(db, companyId, by, "rule.suspended", { document, reason });
}
export async function liftSuspension(db: Db, companyId: string, by: string, document: string, reason: string): Promise<void> {
  const done = await db.tx(companyId, (q) => q("UPDATE rule_suspensions SET lifted_at = now(), lifted_by = $3, lifted_why = $4 WHERE company_id = $1 AND document = $2 AND lifted_at IS NULL RETURNING id", [companyId, document, by, reason]));
  if (!done.length) throw new AppError("NOT_FOUND", "That rule isn't suspended here.");
  await audit(db, companyId, by, "rule.suspension-lifted", { document, reason });
}
