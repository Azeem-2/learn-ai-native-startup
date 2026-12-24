// The plans, and the one check of whether a company may start new work. Every door and every process uses it.
// The founder's price to test with shops in Lahore (docs/pricing.md): a monthly plan that charges for each month the
// customer accepts. The first month is paid when signing up, and that payment pays for the first accepted one. No buyer has confirmed it.
import type { Db } from "../core/db.ts";
import { AppError } from "../core/errors.ts";

export const PRICE = { perAcceptedClose: "9000.00", currency: "PKR" } as const;
/** Whole paisa or cents, as a payment company counts money. */
export const minor = (amount: string) => { const [whole, part = ""] = amount.split("."); return Number(whole) * 100 + Number(part.padEnd(2, "0")); };
export type Plan = "none" | "pilot" | "standard" | "sandbox";
export const payPage = (baseUrl: string) => `${baseUrl}/billing`;

/** A company that hasn't paid can still read, answer questions and approve what is already under way. It can't start new work. */
export async function requirePaid(db: Db, companyId: string, baseUrl: string): Promise<void> {
  const [c] = await db.tx(companyId, (q) => q("SELECT c.plan, b.paid_until > now() AS paid FROM companies c LEFT JOIN billing_accounts b USING (company_id) WHERE c.company_id = $1", [companyId]));
  if (c && (c.plan === "pilot" || c.plan === "sandbox" || (c.plan === "standard" && c.paid))) return;
  throw new AppError("PAYMENT_REQUIRED", `This company has no active plan, so no new work can start. You can still read everything. An owner can pay here: ${payPage(baseUrl)}`);
}
