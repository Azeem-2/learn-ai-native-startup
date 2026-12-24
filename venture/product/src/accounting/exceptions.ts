// Points that are still open about a month, each with its rule. A minor one has an amount under the limit. A suspicion is
// confidential: only the accountant sees it, and nobody else is told that there is one (draft rule 34).
import { z } from "zod";
import type { Query } from "../core/db.ts";
import { AppError } from "../core/errors.ts";
import { isDecimal, magnitude, normal } from "../core/money.ts";
import { principalOf, type Tenant } from "../core/tenant.ts";
import { Reference } from "./authority.ts";
import type { Books } from "./closing.ts";
import { limitUnits } from "./policy.ts";

export interface NewException { period: string; kind: string; rule: string; amount: string | null; what: string; subject: string; confidential?: boolean }
/** Raised once for the same thing. With no amount, or one over the limit, it is material, so the month can't close with it. */
export const raise = (q: Query, companyId: string, by: string, x: NewException) =>
  q("INSERT INTO accounting_exceptions (company_id, period, kind, rule, severity, amount, what, subject, confidential, raised_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (company_id, kind, subject) DO NOTHING",
    [companyId, x.period, x.kind, x.rule, x.amount !== null && magnitude(x.amount) <= limitUnits("minor_exception_up_to") && !x.confidential ? "minor" : "material", x.amount, x.what.slice(0, 500), x.subject.slice(0, 200), x.confidential ?? false, by]);

const accountant = (t: Tenant) => { if (t.agent || !t.authority) throw new AppError("FORBIDDEN", "Only the accountant, with a written authority, can do this."); return principalOf(t); };
export const ExceptionInput = z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), rule: z.string().regex(/^R(0[1-9]|[1-3]\d|4[0-4])$/, "Name the rule, such as R31."), what: z.string().trim().min(5, "Say what is open.").max(500), amount: z.string().refine(isDecimal, "Write the amount as a decimal.").transform(normal).nullable().default(null), confidential: z.boolean().default(false) });
export async function raiseByHand(b: Books, x: z.infer<typeof ExceptionInput>): Promise<void> {
  const by = accountant(b.t);
  if (await b.port.isClosed(b.t, x.period)) throw new AppError("CONFLICT", "This month is closed. Ask for it to be opened again.");
  await b.q((q) => raise(q, b.t.companyId, by, { ...x, kind: x.confidential ? "suspicion" : "note", subject: crypto.randomUUID() }));
}
export const SettleInput = z.object({ id: z.uuid(), resolution: z.string().trim().min(5, "Say what was decided.").max(500), evidence_ref: Reference });
/** Only the accountant settles one, with what was decided and the paper behind it. */
export async function settle(b: Books, x: z.infer<typeof SettleInput>): Promise<{ period: string }> {
  const by = accountant(b.t), [done] = await b.q((q) => q<{ period: string }>("UPDATE accounting_exceptions SET resolution = $3, evidence_ref = $4, resolved_by = $5, resolved_at = now() WHERE company_id = $1 AND id = $2 AND resolved_at IS NULL RETURNING period", [b.t.companyId, x.id, x.resolution, x.evidence_ref, by]));
  if (!done) throw new AppError("NOT_FOUND", "There is no such open point.");
  return done;
}
