// One made-up shop, from signing up to getting money back, through the product's own code and the real Stripe sandbox.
// The database is a throwaway one on this computer. A Stripe test clock jumps a month ahead, so nothing has to wait.
//   node --env-file=.env.stripe scripts/stripe-try.ts            two accepted months, a dispute, then they leave
//   node --env-file=.env.stripe scripts/stripe-try.ts --leaves   they leave before any month is accepted, and get their money back
//   node --env-file=.env.stripe scripts/stripe-try.ts --fails    two accepted months, and the card fails. Then they pay after all
// It prints a payment page. Open it and pay with Stripe's test card: 4242 4242 4242 4242, any later date, any three digits.
import { acceptResult, billingView, chargeResults, decideDispute, openDispute, startCheckout, takePaymentEvent } from "../src/billing/billing.ts";
import { readPaymentEvent, signPaymentEvent, stripe } from "../src/billing/payments.ts";
import { minor, PRICE, requirePaid } from "../src/billing/plans.ts";
import { systemTenant } from "../src/core/tenant.ts";
import { testCore } from "../test/support/core.ts";
import startDatabase from "../test/support/database.ts";
import { admin, db, makeShop } from "../test/support/seed.ts";

const key = process.env.STRIPE_SECRET_KEY ?? "", priceId = process.env.STRIPE_PRICE_ID ?? "", LEAVES = process.argv.includes("--leaves"), FAILS = process.argv.includes("--fails"), wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
if (!/^[sr]k_test_/.test(key) || !priceId) throw new Error("Run scripts/stripe-setup.ts first. Only a test key is allowed.");
async function ask(path: string, form?: Record<string, string>, method = form ? "POST" : "GET"): Promise<any> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { method, headers: { authorization: `Bearer ${key}` }, body: form && new URLSearchParams(form) }), body = (await r.json()) as any;
  if (!r.ok) throw new Error(`Stripe refused ${path.split("?")[0]}: ${body.error?.code ?? r.status}`);
  return body;
}
const ok = (what: string, good: boolean) => { console.log(`${good ? "ok  " : "FAIL"} ${what}`); if (!good) process.exitCode = 1; };
const mayWork = (id: string) => requirePaid(db, id, "x").then(() => true, () => false);

const stop = await startDatabase(), clock = await ask("test_helpers/test_clocks", { frozen_time: String(Math.floor(Date.now() / 1000)), name: "Ledger Desk: a whole month" });
try {
  const t = testCore(), core = { ...t.core, payments: stripe({ secretKey: key, priceId, meterEvent: "accepted_close" }) }, shop = await makeShop("Made-up shop"), owner = await shop.as("owner");
  const customer = (await ask("customers", { test_clock: clock.id, name: "Made-up shop", email: "owner@example.com" })).id as string;
  await admin("UPDATE companies SET plan = 'none' WHERE company_id = $1", [shop.id]);
  await admin("INSERT INTO billing_accounts (company_id, customer_ref) VALUES ($1,$2)", [shop.id, customer]);
  /** Takes the real events about this customer, in order, the way our address for them does: signed, checked, then used. */
  const seen = new Set<string>();
  const deliver = async (type: string, seconds = 60, which = (_: any) => true): Promise<any> => {
    for (let s = 0; s < seconds; s += 3, await wait(3)) for (const e of (await ask(`events?type=${type}&limit=20`)).data) {
      if (seen.has(e.id) || e.data.object.customer !== customer || !which(e.data.object)) continue;
      const raw = JSON.stringify(e), read = await readPaymentEvent(raw, await signPaymentEvent(raw, "made-up-secret"), "made-up-secret");
      seen.add(e.id); ok(`${type}: accepted once`, (await takePaymentEvent(core, read!)) && !(await takePaymentEvent(core, read!)));
      return e.data.object;
    }
    throw new Error(`No ${type} arrived.`);
  };
  ok("without a plan, no new work can start", !(await mayWork(shop.id)));
  const leave = async () => {
    const [{ subscription_ref }] = (await admin("SELECT subscription_ref FROM billing_accounts WHERE company_id = $1", [shop.id])) as [{ subscription_ref: string }];
    await ask(`subscriptions/${subscription_ref}`, undefined, "DELETE"); await deliver("customer.subscription.deleted");
    ok("after cancelling, no new work can start", !(await mayWork(shop.id)));
  };
  console.log(`\nPAY HERE: ${(await startCheckout(core, owner)).url}\n`);
  await deliver("checkout.session.completed", 900);
  ok("after paying for the first month, new work can start", await mayWork(shop.id));
  await deliver("invoice.paid");
  const credit = async () => (await ask(`customers/${customer}`)).invoice_credit_balance?.[PRICE.currency.toLowerCase()] ?? (await ask(`customers/${customer}`)).balance, FIRST = minor(PRICE.perAcceptedClose);
  ok("the first payment is kept as their credit", (await credit()) === -FIRST);
  ok("a second plan is refused", await startCheckout(core, owner).then(() => false, (e) => e.code === "CONFLICT"));
  if (LEAVES) { // they leave before any month was accepted
    await leave();
    ok("the credit is gone", (await credit()) === 0);
    const [{ refund_ref }] = (await admin("SELECT refund_ref FROM billing_accounts WHERE company_id = $1", [shop.id])) as [{ refund_ref: string }];
    const r = await ask(`refunds/${refund_ref}`);
    ok("the first month went back to their card, whole", r.amount === FIRST && r.status === "succeeded");
  } else {
    for (const period of ["2026-02", "2026-03"]) {
      const r = await core.door.command(await systemTenant(db, shop.id, "monthly-close"), "close_period", { period }, `close:${period}:1`);
      await core.door.answer(await shop.as("reviewer"), r.proposalId!, "approve", ""); await acceptResult(core, shop.id, r.proposalId!);
    }
    await admin("UPDATE billable_results SET accepted_at = now() WHERE company_id = $1", [shop.id]);
    ok("two accepted months reported, and not again", (await chargeResults(core, shop.id)) === 2 && (await chargeResults(core, shop.id)) === 0);
    const toNextMonth = async () => {
      await wait(20); // Stripe adds up reported results a little later
      await ask(`test_helpers/test_clocks/${clock.id}/advance`, { frozen_time: String(Math.floor(Date.now() / 1000) + 33 * 86_400) });
      for (let i = 0; i < 60 && (await ask(`test_helpers/test_clocks/${clock.id}`)).status !== "ready"; i++) await wait(3);
    }, major = (n: number) => (n / 100).toFixed(2), coveredFor = async (from: number) => Math.round((Date.parse((await billingView(core, owner)).paid_until!) / 1000 - from) / 86_400);
    if (FAILS) {
      const [{ subscription_ref }] = (await admin("SELECT subscription_ref FROM billing_accounts WHERE company_id = $1", [shop.id])) as [{ subscription_ref: string }];
      const useCard = async (test: string) => { const card = (await ask(`payment_methods/${test}/attach`, { customer })).id as string; await ask(`subscriptions/${subscription_ref}`, { default_payment_method: card }); return card; };
      await useCard("pm_card_chargeCustomerFail");
      await toNextMonth();
      const open = (await ask(`invoices?customer=${customer}&status=open`)).data[0];
      console.log(`     invoice: ${major(open.total)} in all, ${major(open.amount_due)} to pay, tried ${open.attempt_count} time(s), ${open.status}`);
      ok("the first payment covered one month, and the card for the other failed", open.total === 2 * FIRST && open.amount_due === FIRST && open.amount_paid === 0 && open.attempt_count > 0);
      const left = await coveredFor(open.created); ok(`nothing new is covered: access ends ${left} days after the invoice`, left <= 4);
      await admin("UPDATE billing_accounts SET paid_until = now() - interval '1 minute' WHERE company_id = $1", [shop.id]); // our own clock isn't Stripe's, so this is that day
      ok("after that day, no new work can start", !(await mayWork(shop.id)));
      const paid = await ask(`invoices/${open.id}/pay`, { payment_method: await useCard("pm_card_visa") });
      await deliver("invoice.paid", 60, (o) => o.id === open.id);
      ok(`they paid ${major(paid.amount_paid)} with another card, and new work can start`, paid.status === "paid" && (await mayWork(shop.id)));
      await leave();
    } else {
      const d = await openDispute(core, owner, "close:2026-02", "The rent is in the wrong month.");
      ok("an upheld dispute is credited at Stripe", (await decideDispute(core, shop.id, d.id, "upheld", "operator:test", "the customer is right")).credited && (await credit()) === -2 * FIRST);
      await toNextMonth();
      const invoice = await deliver("invoice.paid", 60, (o) => o.billing_reason === "subscription_cycle");
      console.log(`     invoice: ${major(invoice.total)} ${invoice.currency.toUpperCase()} for two accepted months, paid by card ${major(invoice.amount_paid)}`);
      ok("two months on the invoice: the first payment covered one, and the dispute the other", invoice.total === 2 * FIRST && invoice.amount_paid === 0);
      const covered = await coveredFor(invoice.created);
      ok(`the next month is covered (${covered} days from the invoice)`, covered > 30 && covered < 35);
      await leave();
      ok("nothing is refunded, because a month was accepted", (await admin("SELECT refund_ref FROM billing_accounts WHERE company_id = $1", [shop.id]))[0]!.refund_ref === null);
    }
  }
} catch (e) { ok(`it stopped: ${(e as Error).message}`, false); } finally { await ask(`test_helpers/test_clocks/${clock.id}`, undefined, "DELETE"); console.log("The made-up customer is deleted at Stripe."); await stop(); process.exit(); }
