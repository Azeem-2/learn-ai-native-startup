// The operator's own switches, for us and not for customers. Every call needs the operator key and the name of
// the person using it, and every change is written down. It shows IDs, counts and costs, never what records say.
// The one exception is what a customer wrote to us, because a person has to read it to answer.
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { hmac, hmacMatches } from "../core/hash.ts";
import { Grant, endAuthority, grantAuthority, liftSuspension, listAuthorities, suspendRule } from "../accounting/authority.ts";
import { decideDispute } from "../billing/billing.ts";
import { judgeCanary, rollBack } from "../learning/learning.ts";
import { WORKERS } from "../platform/registry.ts";
import { routingReport } from "../platform/report.ts";
import { eraseCompany, eraseConversation, CHANNELS, type Stores } from "./erase.ts";
import { audit } from "./keep.ts";
import { reseal } from "./reseal.ts";
import { mayBeSandbox, resetSandbox } from "./sandbox.ts";
import { closeFeedback, openFeedback } from "../support/feedback.ts";

/** The worker switches, one set for each worker. The Worker gives the real ones. */
export interface Switches {
  stop(worker: string, company: string, reason: string, by: string): Promise<void>;
  resume(worker: string, company: string): Promise<void>;
  setLife(worker: string, state: "active" | "suspended" | "retired", reason: string, by: string): Promise<void>;
}
export interface OpsDeps { core: Core; stores: Stores; switches: Switches; key: string | undefined }

const Why = z.string().trim().min(5, "Give a reason of at least five characters.").max(300);
const WorkerName = z.enum(Object.keys(WORKERS) as [string, ...string[]]);
const read = <T>(schema: z.ZodType<T>, raw: unknown): T => { const r = schema.safeParse(raw); if (!r.success) throw new AppError("INVALID_INPUT", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" ")); return r.data; };

/** Only a long key that matches, and a name for the record. Both sides are hashed, so the time taken says nothing. */
async function operator(request: Request, key: string | undefined): Promise<string> {
  const given = /^Bearer (\S{32,})$/.exec(request.headers.get("authorization") ?? "")?.[1], who = request.headers.get("x-operator")?.trim() ?? "";
  if (!key || key.length < 32 || !given || !(await hmacMatches("ops-key", key, await hmac("ops-key", given)))) throw new AppError("UNAUTHENTICATED", "This needs the operator key.");
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(who)) throw new AppError("INVALID_INPUT", "Say who you are in the x-operator header, such as founder.");
  return `operator:${who}`;
}
export async function ops(request: Request, url: URL, d: OpsDeps, readJson: () => Promise<Record<string, unknown>>): Promise<unknown> {
  const by = await operator(request, d.key), { core } = d, [, , area, id, what, which] = url.pathname.split("/").map(decodeURIComponent), post = request.method === "POST";
  const body = post ? await readJson() : {};
  if (area === "workers" && id && post) {
    const worker = read(WorkerName, id), x = read(z.object({ action: z.enum(["stop", "resume", "suspend", "activate", "retire"]), company: z.string().max(100).default("*"), reason: Why }), body);
    if (x.action === "stop") await d.switches.stop(worker, x.company, x.reason, by);
    else if (x.action === "resume") await d.switches.resume(worker, x.company);
    else await d.switches.setLife(worker, ({ suspend: "suspended", activate: "active", retire: "retired" } as const)[x.action], x.reason, by);
    if (x.company !== "*") await audit(core.db, x.company, by, `worker.${x.action}`, { worker, reason: x.reason });
    console.log(JSON.stringify({ event: "ops.worker", worker, action: x.action, company: x.company, by, reason: x.reason }));
    return { worker, action: x.action, company: x.company };
  }
  if (area !== "companies" || !id) throw new AppError("NOT_FOUND", "There is no such address.");
  const [company] = await core.db.tx(id, (q) => q("SELECT plan FROM companies WHERE company_id = $1", [id]));
  if (!company && what !== "erasures" && what !== "erase") // an erasure that stopped halfway must be able to finish
    throw new AppError("NOT_FOUND", "There is no such company.");
  switch (`${request.method} ${what ?? ""}`) {
    case "GET routing": {
      const day = z.iso.date(), to = read(day, url.searchParams.get("to") ?? new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)), from = read(day, url.searchParams.get("from") ?? new Date(Date.parse(to) - 7 * 86_400_000).toISOString().slice(0, 10));
      return routingReport(core.db, id, from, to);
    }
    case "GET disputes": return { disputes: await core.db.tx(id, (q) => q("SELECT id, result_id, reason, opened_at, decision FROM disputes WHERE company_id = $1 ORDER BY opened_at DESC LIMIT 50", [id])) };
    case "POST disputes": { const x = read(z.object({ decision: z.enum(["upheld", "refused"]), note: Why }), body); return decideDispute(core, id, read(z.uuid(), which), x.decision, by, x.note); }
    case "POST plan": { // a pilot is agreed in writing with a person, so a person turns it on
      const x = read(z.object({ plan: z.enum(["none", "pilot", "sandbox"]), reason: Why }), body);
      if (x.plan === "sandbox") await mayBeSandbox(core, id);
      await core.db.tx(id, (q) => q("UPDATE companies SET plan = $2 WHERE company_id = $1", [id, x.plan]));
      await audit(core.db, id, by, "plan.changed", { plan: x.plan, reason: x.reason });
      return { plan: x.plan };
    }
    case "POST sandbox-reset": { const done = await resetSandbox(core, d.stores, id, new Date()); if (!done) throw new AppError("CONFLICT", "This company isn't a sandbox."); await audit(core.db, id, by, "sandbox.reset", done); return done; }
    case "GET feedback": return { feedback: await openFeedback(core, id) };
    case "POST feedback": { await closeFeedback(core, id, read(z.uuid(), which), read(z.object({ note: Why }), body).note); return { closed: which }; }
    case "GET authorities": return { authorities: await listAuthorities(core.db, id) };
    case "POST authorities": // who may approve for this company. The signed paper is kept outside this product, and only its short name is here
      if (which) { await endAuthority(core.db, id, by, read(z.uuid(), which), read(z.object({ reason: Why }), body).reason); return { ended: which }; }
      return grantAuthority(core.db, id, by, read(Grant.extend({ reason: Why }), body));
    case "POST rule-suspensions": { // stops one rule here now. The expert withdraws a rule for everyone in ../ksor
      const x = read(z.object({ action: z.enum(["suspend", "lift"]), document: z.string().regex(/^[a-z0-9/-]{3,100}\.md$/), reason: Why }), body);
      await (x.action === "suspend" ? suspendRule : liftSuspension)(core.db, id, by, x.document, x.reason);
      return { document: x.document, action: x.action };
    }
    case "POST bank-accounts": { // another bank account of the same business, with its own statements
      const x = read(z.object({ code: z.string().regex(/^103[1-9]$/, "Use 1031 to 1039."), name: z.string().trim().min(3).max(80), reason: Why }), body);
      const made = await core.db.tx(id, (q) => q("INSERT INTO accounts (company_id, code, name, kind, bank) SELECT company_id, $2, $3, 'asset', true FROM companies WHERE company_id = $1 AND rule_pack IS NOT NULL ON CONFLICT DO NOTHING RETURNING code", [id, x.code, x.name]));
      if (!made.length) throw new AppError("CONFLICT", "That code is taken, or this company doesn't use the accountant's accounts.");
      await audit(core.db, id, by, "bank-account.added", { code: x.code, reason: x.reason });
      return { code: x.code };
    }
    case "POST rollback": return rollBack(core, id, by, read(z.object({ reason: Why }), body).reason);
    case "GET canary": return { canary: await judgeCanary(core, id) };
    case "POST erase": {
      const x = read(z.object({ confirm: z.string(), reason: Why }), body);
      if (x.confirm !== id) throw new AppError("INVALID_INPUT", "Repeat the company's ID in confirm. This can't be undone.");
      return eraseCompany(core, d.stores, id, by, x.reason);
    }
    case "POST erase-conversation": { const x = read(z.object({ user_id: z.string().min(1).max(100), channel: z.enum(CHANNELS as [string, ...string[]]).default("whatsapp"), reason: Why }), body); return eraseConversation(core, d.stores, id, x.user_id, x.channel, by, x.reason); }
    case "POST second-step-reset": { // someone lost their phone and their recovery codes. Runbook 10 says how a person checks who is asking
      const x = read(z.object({ user_id: z.string().min(1).max(100), reason: Why }), body);
      const companies = await d.stores.signIn(async (q) => {
        const all = (await q(`SELECT "organizationId" AS id FROM auth.member WHERE "userId" = $1`, [x.user_id])).map((r) => r.id as string);
        if (!all.includes(id)) throw new AppError("NOT_FOUND", "This person isn't in that company.");
        await q(`DELETE FROM auth."twoFactor" WHERE "userId" = $1`, [x.user_id]);
        await q(`UPDATE auth."user" SET "twoFactorEnabled" = false WHERE id = $1`, [x.user_id]);
        await q(`DELETE FROM auth.session WHERE "userId" = $1`, [x.user_id]);
        return all;
      });
      for (const c of companies) await audit(core.db, c, by, "second-step.reset", { userId: x.user_id, ...(c === id ? { reason: x.reason } : {}) });
      return { reset: x.user_id };
    }
    case "POST reseal": { const done = await reseal(core, d.stores.signIn, id); await audit(core.db, id, by, "keys.resealed", done); return done; }
    case "GET erasures": return { erasures: await core.db.tx(id, (q) => q("SELECT id, scope, at, requested_by, verified, lines, not_erased FROM erasures WHERE company_id = $1 ORDER BY at DESC", [id])) };
  }
  throw new AppError("NOT_FOUND", "There is no such address.");
}
