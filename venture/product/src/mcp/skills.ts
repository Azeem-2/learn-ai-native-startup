// Skills served to AI apps. The shared one ships with a release after the expert approves it. A company's own
// is built from its settings, and is served only to that company, and only once its owner approved that version.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { recheck, type Tenant } from "../core/tenant.ts";
import shared from "../skills/shared.generated.json" with { type: "json" };

export interface Skill { name: string; description: string; version: string; body: string }
/** Only what the expert approved ships here. It is empty until then, and scripts/build-skills.ts says why. */
export const sharedSkills = { list: shared.skills as Skill[] };
export const COMPANY_SKILL = "company-books";
export const clean = (s: string) => s.replace(/[\r\n`<>#]/g, " ").slice(0, 120); // a company's words stay one plain line each

/** Drafts the company's skill from its current settings. Nothing is served until the owner approves it. */
export async function draftCompanySkill(core: Core, tenant: Tenant): Promise<{ version: number; body: string }> {
  const t = await recheck(core.db, tenant);
  if (t.agent || !may(t, "settings")) throw new AppError("FORBIDDEN", "Only a signed-in owner can do this.");
  const accounts = (await core.door.read(t, "list_accounts", (p, me) => p.listAccounts(me))).data.filter((a) => !a.ownerOnly); // members of every role can read a skill
  return core.db.tx(t.companyId, async (q) => {
    const [c] = await q("SELECT name, currency FROM companies WHERE company_id = $1", [t.companyId]);
    const limits = core.rules.for(t).set.documents.flatMap((d) => d.policies.flatMap((p) => (p.kind === "post_without_review" && p.currency === c!.currency ? [`Entries up to ${p.up_to} ${p.currency} can be recorded with no reviewer (rule ${d.document}, version ${d.version.slice(0, 8)}).`] : [])));
    const body = [`# The books of ${clean(c!.name)}`, "", `Amounts are in ${c!.currency} unless a record says otherwise.`, "", "## Accounts", "", ...accounts.map((a) => `- ${a.code}: ${clean(a.name)} (${a.kind})`), "", "## Approvals", "", ...(limits.length ? limits : ["Every entry needs a reviewer, because no approved rule sets a limit yet."]), "", "## How to work here", "", "- Take every figure from a tool, with its dates and sources.", "- When no approved rule gives an account, ask the owner. Never guess.", "- Only a person approves, when they are asked to confirm."].join("\n");
    const [last] = await q("SELECT version, body FROM company_skills WHERE company_id = $1 AND name = $2 ORDER BY version DESC LIMIT 1", [t.companyId, COMPANY_SKILL]);
    if (last?.body === body) return { version: last.version, body };
    const version = (last?.version ?? 0) + 1;
    await q("INSERT INTO company_skills (company_id, name, version, body, made_by) VALUES ($1,$2,$3,$4,$5)", [t.companyId, COMPANY_SKILL, version, body, t.userId]);
    return { version, body };
  });
}
export async function approveCompanySkill(core: Core, tenant: Tenant, version: number): Promise<void> {
  const t = await recheck(core.db, tenant);
  if (t.agent || !may(t, "settings")) throw new AppError("FORBIDDEN", "Only a signed-in owner can approve this.");
  await core.db.tx(t.companyId, async (q) => {
    if (!(await q("UPDATE company_skills SET approved_by = $4, approved_at = now() WHERE company_id = $1 AND name = $2 AND version = $3 AND approved_at IS NULL RETURNING version", [t.companyId, COMPANY_SKILL, version, t.userId])).length) throw new AppError("NOT_FOUND", "There is no draft with this version.");
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'skill.approved',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ name: COMPANY_SKILL, version })]);
  });
}
/** What this person's app may load now: the shared skills, and this company's newest approved version. */
export async function skillsFor(core: Core, tenant: Tenant): Promise<Skill[]> {
  const t = await recheck(core.db, tenant);
  const rows = await core.db.tx(t.companyId, (q) => q("SELECT DISTINCT ON (name) name, version, body FROM company_skills WHERE company_id = $1 AND approved_at IS NOT NULL ORDER BY name, version DESC", [t.companyId]));
  return [...sharedSkills.list, ...rows.map((r) => ({ name: r.name as string, version: String(r.version), body: r.body as string, description: "This company's accounts, approval limit and way of working. Load it before recording or explaining anything in its books." }))];
}
