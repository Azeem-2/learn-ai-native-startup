// What we charge for: a month a person accepted. Nothing else is charged, nothing is charged twice, and an
// upheld dispute gives the money back and marks the result as wrong.
// It is a monthly plan. Work starts once the first month is paid, and we keep that money as the customer's credit: it pays
// for the first month they accept. If they leave before they accept one, it goes back to their card.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { recheck, type Tenant } from "../core/tenant.ts";
import { acceptOnce } from "../workflows/events.ts";
import type { Payments, readPaymentEvent } from "./payments.ts";
import { minor, payPage, PRICE } from "./plans.ts";

const payments = (core: Core): Payments => { if (!core.payments) throw new AppError("UNAVAILABLE", "Payments aren't set up yet."); return core.payments; };
const owner = async (core: Core, tenant: Tenant) => { const t = await recheck(core.db, tenant); if (t.agent || !may(t, "settings")) throw new AppError("FORBIDDEN", "Only a signed-in owner can do this."); return t; };

export async function startCheckout(core: Core, tenant: Tenant): Promise<{ url: string }> {
  const t = await owner(core, tenant), [b] = await core.db.tx(t.companyId, (q) => q("SELECT c.plan, b.customer_ref, b.subscription_ref FROM companies c LEFT JOIN billing_accounts b USING (company_id) WHERE c.company_id = $1", [t.companyId]));
  if (b?.plan === "standard" && b.subscription_ref) throw new AppError("CONFLICT", "This company already has a plan. A second one would charge each month twice. If an invoice is unpaid, pay it from the payment company's email.");
  return payments(core).checkout({ companyId: t.companyId, customer: b?.customer_ref ?? null, returnTo: payPage(core.baseUrl), key: `checkout:${t.companyId}:${new Date().toISOString().slice(0, 13)}` });
}
type PaymentEvent = NonNullable<Awaited<ReturnType<typeof readPaymentEvent>>>;
/** The processor tells us a company paid or stopped. The company is the one we named at checkout, in a signed event. */
export async function takePaymentEvent(core: Core, e: PaymentEvent): Promise<boolean> {
  const o = e.data.object, companyId = (o.client_reference_id ?? o.metadata?.company_id ?? o.subscription_details?.metadata?.company_id ?? o.parent?.subscription_details?.metadata?.company_id) as string | undefined;
  if (!companyId || !(await core.db.tx(companyId, (q) => q("SELECT 1 FROM companies WHERE company_id = $1", [companyId]))).length) return false; // the payment account may serve other products too
  return (await acceptOnce(core.db, companyId, "payments", e.id, async () => {
    if (e.type === "invoice.paid" && o.billing_reason === "subscription_create" && Number(o.amount_paid) > 0) await keepFirstMonth(core, companyId, o);
    await core.db.tx(companyId, async (q) => {
      const save = (column: "customer_ref" | "subscription_ref", v: unknown) => typeof v === "string" ? q(`INSERT INTO billing_accounts (company_id, ${column}) VALUES ($1,$2) ON CONFLICT (company_id) DO UPDATE SET ${column} = $2, updated_at = now()`, [companyId, v]) : null;
      // The first invoice is paid when signing up, and each later one is for the month that just ended. Any of them, once
      // paid, covers work until the next one is due, and three days more, the founder's choice. A month that starts on the last
      // day of one month ends on the last day of the next: 28 February to 31 March.
      const cover = async () => {
        await q("UPDATE billing_accounts SET paid_until = greatest(paid_until, to_timestamp($2) + interval '1 month 3 days', to_timestamp($2) + interval '1 day' + interval '1 month' + interval '2 days'), updated_at = now() WHERE company_id = $1", [companyId, Number(o.created)]);
        await q("UPDATE companies SET plan = 'standard' WHERE company_id = $1", [companyId]);
      };
      // The last invoice is often paid after the plan has ended. It settles the past and starts nothing new. The first one always starts it.
      const ended = async () => o.billing_reason !== "subscription_create" && (await q("SELECT 1 FROM companies c JOIN billing_accounts b USING (company_id) WHERE c.company_id = $1 AND c.plan = 'none' AND b.subscription_ref IS NOT NULL", [companyId])).length > 0;
      if (e.type === "checkout.session.completed" && typeof o.subscription === "string") { await save("customer_ref", o.customer); await save("subscription_ref", o.subscription); if (o.payment_status === "paid") await cover(); } // a slow way to pay is confirmed later, by its invoice
      if (e.type === "invoice.paid") { await save("customer_ref", o.customer); if (!(await ended())) await cover(); }
      if (e.type === "customer.subscription.deleted") await q("UPDATE companies SET plan = 'none' WHERE company_id = $1 AND plan = 'standard' AND coalesce((SELECT subscription_ref FROM billing_accounts WHERE company_id = $1), $2) = $2", [companyId, o.id]); // an older subscription ending changes nothing
      await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,'system:payments',$2,'{}')", [companyId, `billing.${e.type}`]);
    });
    if (e.type === "customer.subscription.deleted") await giveBackUnused(core, companyId, o.id);
    return true;
  })) ?? false;
}

/** What was paid when signing up becomes credit, so the first accepted month costs nothing more. */
async function keepFirstMonth(core: Core, companyId: string, invoice: Record<string, any>) {
  if ((await core.db.tx(companyId, (q) => q("SELECT 1 FROM billing_accounts WHERE company_id = $1 AND prepaid_invoice = $2", [companyId, invoice.id]))).length) return;
  const { ref } = await payments(core).credit({ customer: invoice.customer, amountMinor: Number(invoice.amount_paid), currency: invoice.currency, reason: "Your first month, paid when you signed up", key: `prepaid:${companyId}:${invoice.id}` });
  await core.db.tx(companyId, (q) => q(`INSERT INTO billing_accounts (company_id, customer_ref, prepaid_invoice, prepaid_ref, prepaid_minor, prepaid_at) VALUES ($1,$2,$3,$4,$5, now())
    ON CONFLICT (company_id) DO UPDATE SET prepaid_invoice = $3, prepaid_ref = $4, prepaid_minor = $5, prepaid_at = now(), refund_ref = NULL, updated_at = now()`, [companyId, invoice.customer, invoice.id, ref, Number(invoice.amount_paid)]));
}
export type MoneyTrouble = "refund_failed" | "left_with_credit";
/** Money we may owe someone, that code can't settle. We hear about each once, by email (src/index.ts). */
async function personNeeded(core: Core, companyId: string, what: MoneyTrouble, invoice: string) {
  console.error(JSON.stringify({ alert: what, companyId }));
  await core.db.tx(companyId, (q) => q(`INSERT INTO outbox (company_id, topic, body, correlation_id) SELECT $1,'billing.person_needed',$2::jsonb,$3
    WHERE NOT EXISTS (SELECT 1 FROM outbox WHERE company_id = $1 AND topic = 'billing.person_needed' AND body = $2::jsonb)`, [companyId, JSON.stringify({ what, invoice }), crypto.randomUUID()]));
}
/** They left. With no accepted month since they paid, the first payment goes back: first we take our credit away, then the card gets the money. */
async function giveBackUnused(core: Core, companyId: string, subscription: string) {
  const [b] = await core.db.tx(companyId, (q) => q(`SELECT b.customer_ref, b.prepaid_invoice, b.prepaid_minor, (SELECT count(*) FROM billable_results r WHERE r.company_id = b.company_id AND r.accepted_at >= b.prepaid_at AND r.state <> 'credited')::int AS accepted,
      (SELECT count(*) FROM disputes d WHERE d.company_id = b.company_id AND d.credit_ref IS NOT NULL AND d.decided_at >= b.prepaid_at)::int AS credits
    FROM billing_accounts b WHERE b.company_id = $1 AND b.subscription_ref = $2 AND b.prepaid_invoice IS NOT NULL AND b.refund_ref IS NULL`, [companyId, subscription]));
  if (!b) return;
  if (b.accepted) { if (b.credits) await personNeeded(core, companyId, "left_with_credit", b.prepaid_invoice); return; } // a person checks what they are owed
  await payments(core).credit({ customer: b.customer_ref, amountMinor: -b.prepaid_minor, currency: PRICE.currency, reason: "Your first month goes back to your card", key: `prepaid-back:${companyId}:${b.prepaid_invoice}` });
  const { ref } = await payments(core).refund({ invoice: b.prepaid_invoice, key: `refund:${companyId}:${b.prepaid_invoice}` }).catch(async (e) => { await personNeeded(core, companyId, "refund_failed", b.prepaid_invoice); throw e; }); // they send the event again for three days
  await core.db.tx(companyId, async (q) => {
    await q("UPDATE billing_accounts SET refund_ref = $2, updated_at = now() WHERE company_id = $1", [companyId, ref]);
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,'system:payments','billing.first_month_refunded','{}')", [companyId]);
  });
}

/** Called once the books say a month is closed. It is billable only when a person signed it off and the plan charges. */
export async function acceptResult(core: Core, companyId: string, proposalId: string): Promise<boolean> {
  return core.db.tx(companyId, async (q) => {
    const [p] = await q("SELECT p.payload->>'period' AS period, r.body->>'approved_by' AS by, c.plan FROM proposals p JOIN companies c USING (company_id) JOIN door_records r ON r.company_id = p.company_id AND r.proposal_id = p.id AND r.kind = 'approval' WHERE p.company_id = $1 AND p.id = $2 AND p.operation = 'close_period' AND p.state = 'COMMITTED'", [companyId, proposalId]);
    if (!p || p.plan !== "standard") return false;
    return (await q("INSERT INTO billable_results (company_id, id, accepted_by, price, currency) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id", [companyId, `close:${p.period}`, p.by, PRICE.perAcceptedClose, PRICE.currency])).length > 0;
  });
}
/** Reports accepted results that aren't charged yet. The processor counts each ID once, but only remembers it for about
 *  a day. So if we began to report one more than 20 hours ago and never heard back, a person checks their dashboard. */
export async function chargeResults(core: Core, companyId: string): Promise<number> {
  if (!core.payments) return 0;
  const rows = await core.db.tx(companyId, (q) => q("SELECT r.id, r.accepted_at, b.customer_ref FROM billable_results r JOIN billing_accounts b USING (company_id) WHERE r.company_id = $1 AND r.state = 'accepted' AND r.charged_at IS NULL AND b.customer_ref IS NOT NULL ORDER BY r.id", [companyId]));
  let sent = 0;
  for (const r of rows) {
    const [go] = await core.db.tx(companyId, (q) => q("UPDATE billable_results SET reported_at = coalesce(reported_at, now()) WHERE company_id = $1 AND id = $2 AND (reported_at IS NULL OR reported_at > now() - interval '20 hours') RETURNING id", [companyId, r.id]));
    if (!go) { console.error(JSON.stringify({ alert: "charge_unknown", companyId, result: r.id })); continue; }
    await core.payments.reportResult({ customer: r.customer_ref, id: `${companyId}:${r.id}`, at: r.accepted_at });
    await core.db.tx(companyId, (q) => q("UPDATE billable_results SET charged_at = now() WHERE company_id = $1 AND id = $2 AND charged_at IS NULL", [companyId, r.id]));
    sent++;
  }
  return sent;
}
export async function openDispute(core: Core, tenant: Tenant, resultId: string, reason: string): Promise<{ id: string }> {
  const t = await owner(core, tenant);
  if (reason.trim().length < 5) throw new AppError("INVALID_INPUT", "Say what was wrong with the result.");
  return core.db.tx(t.companyId, async (q) => {
    const moved = await q("UPDATE billable_results SET state = 'disputed' WHERE company_id = $1 AND id = $2 AND state = 'accepted' RETURNING id", [t.companyId, resultId]);
    if (!moved.length) throw new AppError("NOT_FOUND", "There is no result with this ID that can be disputed.");
    const [d] = await q("INSERT INTO disputes (company_id, result_id, reason, opened_by) VALUES ($1,$2,$3,$4) RETURNING id", [t.companyId, resultId, reason.trim().slice(0, 2000), t.userId]);
    return { id: d!.id as string };
  });
}
/** Our own decision, made by a person with the operator key. Upheld: money back if it was charged, and never charged if it wasn't. */
export async function decideDispute(core: Core, companyId: string, id: string, decision: "upheld" | "refused", by: string, note: string): Promise<{ state: string; credited: boolean }> {
  const [d] = await core.db.tx(companyId, (q) => q("SELECT d.result_id, d.decision, r.price::text, r.currency, r.charged_at, b.customer_ref FROM disputes d JOIN billable_results r ON r.company_id = d.company_id AND r.id = d.result_id LEFT JOIN billing_accounts b ON b.company_id = d.company_id WHERE d.company_id = $1 AND d.id = $2", [companyId, id]));
  if (!d) throw new AppError("NOT_FOUND", "There is no such dispute.");
  if (d.decision) throw new AppError("CONFLICT", `This was already ${d.decision}.`);
  const refund = decision === "upheld" && d.charged_at;
  const ref = refund ? (await payments(core).credit({ customer: d.customer_ref, amountMinor: minor(String(d.price)), currency: d.currency, reason: `Credit for ${d.result_id}`, key: `credit:${companyId}:${id}` })).ref : null;
  await core.db.tx(companyId, async (q) => {
    await q("UPDATE disputes SET decision = $3, decided_by = $4, decided_at = now(), note = $5, credit_ref = $6 WHERE company_id = $1 AND id = $2 AND decision IS NULL", [companyId, id, decision, by, note.slice(0, 2000), ref]);
    await q("UPDATE billable_results SET state = $3 WHERE company_id = $1 AND id = $2 AND state = 'disputed'", [companyId, d.result_id, decision === "upheld" ? "credited" : "accepted"]);
    if (decision === "upheld") await q("INSERT INTO outbox (company_id, topic, body, correlation_id) VALUES ($1,'result.rejected',$2,$3)", [companyId, JSON.stringify({ result: d.result_id, dispute: id }), crypto.randomUUID()]);
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,$3,$4)", [companyId, by, `dispute.${decision}`, JSON.stringify({ id, result: d.result_id })]);
  });
  return { state: decision === "upheld" ? "credited" : "accepted", credited: Boolean(ref) };
}
export async function billingView(core: Core, tenant: Tenant) {
  const t = await recheck(core.db, tenant);
  if (!may(t, "settings")) throw new AppError("FORBIDDEN", "Only the owner sees billing.");
  return core.db.tx(t.companyId, async (q) => ({
    plan: (await q("SELECT plan FROM companies WHERE company_id = $1", [t.companyId]))[0]!.plan as Plan,
    paid_until: ((await q("SELECT paid_until FROM billing_accounts WHERE company_id = $1", [t.companyId]))[0]?.paid_until as Date | null | undefined)?.toISOString() ?? null,
    results: await q<{ id: string; state: string; price: string; currency: string; charged: boolean }>("SELECT id, state, price::text, currency, charged_at IS NOT NULL AS charged FROM billable_results WHERE company_id = $1 ORDER BY id DESC LIMIT 36", [t.companyId]),
  }));
}
type Plan = "none" | "pilot" | "standard" | "sandbox";
