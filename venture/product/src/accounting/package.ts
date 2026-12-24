// The month's accounts as the owner and the accountant see them, and what the accountant does with them. No AI app can reach this.
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { recheck, type Tenant } from "../core/tenant.ts";
import { Period } from "../dsor/operations.ts";
import { CheckInput, closingProblems, controls, gather, recordCheck, reports, statusOf, type Books, type Control } from "./closing.ts";
import { ExceptionInput, raiseByHand, settle, SettleInput } from "./exceptions.ts";

const read = <T>(schema: z.ZodType<T>, raw: unknown): T => { const r = schema.safeParse(raw); if (!r.success) throw new AppError("INVALID_INPUT", r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" ")); return r.data; };
async function withBooks<T>(core: Core, tenant: Tenant, work: (b: Books) => Promise<T>): Promise<T> {
  const t = await recheck(core.db, tenant);
  if (t.agent || !may(t, "accounts_package")) throw new AppError("FORBIDDEN", "Only the owner and the accountant can see the month's accounts.");
  if (!t.pack) throw new AppError("NOT_FOUND", "This company doesn't use the accountant's rule pack.");
  return (await core.door.read(t, "accounts_package", (port, me) => work({ t: me, port, q: (w) => core.db.tx(me.companyId, w) }))).data;
}
export const accountsView = (core: Core, tenant: Tenant, period: string) => withBooks(core, tenant, async (b) => {
  const full = b.t.authority !== null, month = read(Period, period), g = await gather(b, month);
  return { period: month, company: b.t.companyName, status: statusOf(g, full), can_check: full && !g.isClosed, can_lock: b.t.authority?.mayLock ?? false, checklist: controls(g, full), reports: reports(g, full) };
});
export type AccountsView = Awaited<ReturnType<typeof accountsView>>;

/** Wakes a close that is waiting, but only when nothing is left to check, so it doesn't ask for a sign-off it can't have. */
const wake = async (core: Core, b: Books, period: string) => { if (!(await closingProblems(b, period))) await core.wakeClose(b.t.companyId, period); };
export const checkControl = (core: Core, tenant: Tenant, raw: unknown): Promise<Control> => withBooks(core, tenant, async (b) => { const x = read(CheckInput, raw), now = await recordCheck(b, x); await wake(core, b, x.period); return now; });
export const openException = (core: Core, tenant: Tenant, raw: unknown) => withBooks(core, tenant, (b) => raiseByHand(b, read(ExceptionInput, raw)));
export const settleException = (core: Core, tenant: Tenant, raw: unknown) => withBooks(core, tenant, async (b) => wake(core, b, (await settle(b, read(SettleInput, raw))).period));
