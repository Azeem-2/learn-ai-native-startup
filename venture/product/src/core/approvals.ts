// Approval links. A link only opens the request: approving still needs the named reviewer, signed in to
// the right company. We store the token's hash, so reading the database doesn't give anyone a link.
import { safeError } from "./log.ts";
import type { Core } from "./app.ts";
import { AppError } from "./errors.ts";
import { matches, randomToken, sha256, sign } from "./hash.ts";
import { holders } from "../accounting/authority.ts";
import { judged } from "../platform/assign.ts";
import { may } from "./roles.ts";
import { isSystem, type Tenant } from "./tenant.ts";
import type { DoorResult } from "../dsor/door.ts";

const LINK_HOURS = 72; // long enough for a weekend

/** A request about an account only the owner may see goes to owners only, and nobody else can open or answer it. */
export async function ownersOnly(core: Core, t: Tenant, payload: unknown): Promise<boolean> {
  const used = ((payload as { lines?: { account: string }[] }).lines ?? []).map((l) => l.account);
  return used.length > 0 && (await core.door.read(t, "list_accounts", (p, me) => p.listAccounts(me))).data.some((a) => a.ownerOnly && used.includes(a.code));
}
async function mayOpen(core: Core, t: Tenant, payload: unknown) {
  if (!may(t, "owner_only_accounts") && (await ownersOnly(core, t, payload))) throw new AppError("FORBIDDEN", "Only an owner can see this request.");
}

/** Makes a signed link to one request for one reviewer. */
export async function createApprovalLink(core: Core, t: Tenant, proposalId: string, reviewerId: string): Promise<string> {
  const proposal = await core.door.proposal(t, proposalId);
  const token = randomToken(), expires = Math.min(Date.now() + LINK_HOURS * 3600_000, proposal.expires_at?.getTime() ?? Infinity);
  await core.db.tx(t.companyId, async (q) => {
    const [member] = await q("SELECT role FROM memberships WHERE company_id = $1 AND user_id = $2 AND role IN ('reviewer','owner')", [t.companyId, reviewerId]);
    if (!member || (t.pack && !(await q("SELECT 1 WHERE has_authority($1, $2, false, false)", [t.companyId, reviewerId])).length)) throw new AppError("INVALID_INPUT", "That person can't approve for this company.");
    await q("INSERT INTO approval_links (company_id, token_hash, proposal_id, reviewer_id, expires_at) VALUES ($1,$2,$3,$4,$5)", [t.companyId, await sha256(token), proposalId, reviewerId, new Date(expires)]);
  });
  const body = `${t.companyId}.${token}.${expires}`;
  return `${core.baseUrl}/approve/${body}.${await sign(core.keys, `approval-link:${body}`)}`;
}
/** Checks the signature and the date, and says which company it is for, before anything is read. */
export async function readApprovalLink(core: Core, link: string): Promise<{ companyId: string; tokenHash: string }> {
  const [companyId, token, expires, signature, extra] = link.split(".");
  if (!companyId || !token || !expires || !signature || extra !== undefined || !(await matches(core.keys, `approval-link:${companyId}.${token}.${expires}`, signature)))
    throw new AppError("NOT_FOUND", "This link isn't valid.");
  if (Number(expires) < Date.now()) throw new AppError("EXPIRED", "This link has expired. Ask for a new one.");
  return { companyId, tokenHash: await sha256(token) };
}
/** Loads what the link points at, for its named reviewer only. */
export async function openApprovalLink(core: Core, t: Tenant, link: string) {
  const { companyId, tokenHash } = await readApprovalLink(core, link);
  if (companyId !== t.companyId) throw new AppError("FORBIDDEN", "This link is for another company. Switch to it and open the link again.");
  const [row] = await core.db.tx(t.companyId, (q) => q("SELECT proposal_id, reviewer_id, used_at FROM approval_links WHERE company_id = $1 AND token_hash = $2", [t.companyId, tokenHash]));
  if (!row) throw new AppError("NOT_FOUND", "This link isn't valid.");
  if (row.reviewer_id !== t.userId) throw new AppError("FORBIDDEN", "This link was sent to someone else.");
  const proposal = await core.door.proposal(t, row.proposal_id);
  await mayOpen(core, t, proposal.payload);
  return { proposal, status: await core.door.status(t, row.proposal_id), used: Boolean(row.used_at), tokenHash };
}
export async function answerApprovalLink(core: Core, t: Tenant, link: string, decision: "approve" | "reject", reason = "", seconds = 0): Promise<DoorResult> {
  const { proposal, tokenHash } = await openApprovalLink(core, t, link);
  const result = await answerRequest(core, t, proposal.id, decision, reason);
  await core.db.tx(t.companyId, (q) => q("UPDATE approval_links SET used_at = coalesce(used_at, now()) WHERE company_id = $1 AND token_hash = $2", [t.companyId, tokenHash]));
  if (seconds > 0) await recordReview(core, t, proposal.id, proposal.correlation_id, seconds).catch((error: Error) => console.error(JSON.stringify({ event: "review.not_counted", message: safeError(error) })));
  return result;
}
/** How long a person looked at one request, for our own costs. The browser says it, so it is capped and decides nothing. */
async function recordReview(core: Core, t: Tenant, proposalId: string, correlationId: string, seconds: number) {
  const minutes = (Math.min(seconds, 30 * 60) / 60).toFixed(2);
  await core.db.tx(t.companyId, (q) => q("INSERT INTO usage_rows (company_id, key, job_id, correlation_id, kind, worker, review_minutes) VALUES ($1,$2,$3,$4,'review','person',$5) ON CONFLICT DO NOTHING", [t.companyId, `review:${proposalId}`, proposalId, correlationId, minutes]));
}
/** The one function every screen and link uses to answer. It also wakes the close that is waiting. */
export async function answerRequest(core: Core, t: Tenant, proposalId: string, decision: "approve" | "reject", reason = ""): Promise<DoorResult> {
  await mayOpen(core, t, (await core.door.proposal(t, proposalId)).payload);
  const result = await core.door.answer(t, proposalId, decision, reason);
  const p = await core.door.proposal(t, proposalId);
  if (result.status === "committed" || result.status === "rejected") await judged(core.db, t.companyId, p.correlation_id, decision === "approve" ? "accepted" : "rejected"); // what the reviewer thought of the work that asked
  await wakeFor(core, t.companyId, p.payload);
  return result;
}
/** Wakes the close of every month a finished request touches. A match names two IDs and no date, so its bank line gives the month.
 *  Without this, a close whose last open request is a match sleeps until its three days run out. */
export async function wakeFor(core: Core, companyId: string, payload: unknown): Promise<void> {
  const x = payload as { date?: string; period?: string; bankLineId?: string | null }, months = new Set([x.period ?? x.date?.slice(0, 7)]);
  if (x.bankLineId) months.add((await core.db.tx(companyId, (q) => q<{ month: string }>("SELECT to_char(line_date, 'YYYY-MM') AS month FROM bank_lines WHERE company_id = $1 AND id = $2", [companyId, x.bankLineId])))[0]?.month);
  for (const month of months) if (month) await core.wakeClose(companyId, month);
}
/** Whose yes a request needs, in a company with the accountant's rule pack. */
export const needOf = (p: { operation: string; result: unknown }) => ((p.result as { partner?: boolean } | null)?.partner ? "partner" : p.operation === "close_period" ? "lock" : "any") as "any" | "lock" | "partner";
/** Who should be asked: the company's other reviewers, or its other owners when it has none. */
export async function reviewersOf(core: Core, t: Tenant, payload: unknown = {}, asker = isSystem(t) ? null : t.userId, need: "any" | "lock" | "partner" = "any"): Promise<string[]> {
  if (t.pack) return (await holders(core.db, t.companyId, need)).filter((id) => id !== asker); // only the accountant, and nobody instead of them
  const rows = await core.db.tx(t.companyId, (q) => q<{ user_id: string; role: string }>("SELECT user_id, role FROM memberships WHERE company_id = $1 AND role IN ('reviewer','owner') ORDER BY user_id", [t.companyId]));
  const others = rows.filter((r) => r.user_id !== asker); // nobody approves what was asked for them
  const reviewers = (await ownersOnly(core, t, payload)) ? [] : others.filter((r) => r.role === "reviewer"), owners = others.filter((r) => r.role === "owner");
  return (reviewers.length ? reviewers : owners).map((r) => r.user_id);
}
