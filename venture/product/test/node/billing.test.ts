// What we charge for, and what we never charge for. The processor here is a stand-in: no money moves.
import { describe, expect, it, vi } from "vitest";
import { acceptResult, billingView, chargeResults, decideDispute, openDispute, startCheckout, takePaymentEvent } from "../../src/billing/billing.ts";
import { readPaymentEvent, signPaymentEvent, stripe } from "../../src/billing/payments.ts";
import { PRICE, requirePaid } from "../../src/billing/plans.ts";
import { systemTenant } from "../../src/core/tenant.ts";
import { startDueCloses } from "../../src/workflows/events.ts";
import { testCore } from "../support/core.ts";
import { admin, db, expense, makeShop, type Shop } from "../support/seed.ts";

const setPlan = (shop: Shop, plan: string) => admin("UPDATE companies SET plan = $2 WHERE company_id = $1", [shop.id, plan]);
const at = (days = 0) => Math.floor(Date.now() / 1000) + days * 86_400;
// These copy what Stripe's sandbox sends. Signing up pays the first invoice at once, and the next one comes a month later, for
// the month that has just ended.
const signedUp = (company: string, sub = `sub_${company}`, created = at(), payment_status = "paid") => ({ id: `evt_${crypto.randomUUID()}`, type: "checkout.session.completed", data: { object: { created, mode: "subscription", status: "complete", payment_status, customer: `cus_${company}`, subscription: sub, client_reference_id: company } } });
const paidEvent = (company: string, id = `evt_${crypto.randomUUID()}`, created = at()) => ({ id, type: "invoice.paid", data: { object: { created, customer: `cus_${company}`, parent: { subscription_details: { metadata: { company_id: company } } }, lines: { data: [{ period: { start: created - 30 * 86_400, end: created } }] } } } });
const firstInvoice = (company: string, invoice = `in_${company}`) => ({ id: `evt_${crypto.randomUUID()}`, type: "invoice.paid", data: { object: { id: invoice, created: at(), customer: `cus_${company}`, billing_reason: "subscription_create", amount_paid: FIRST, currency: "pkr", parent: { subscription_details: { metadata: { company_id: company } } } } } });
const FIRST = Number(PRICE.perAcceptedClose) * 100;
const cancelled = (company: string, sub = `sub_${company}`) => ({ id: `evt_${crypto.randomUUID()}`, type: "customer.subscription.deleted", data: { object: { id: sub, metadata: { company_id: company } } } });
/** A month closed and signed off by the reviewer. */
async function closedMonth(c: ReturnType<typeof testCore>, shop: Shop, period: string, decision: "approve" | "reject" = "approve") {
  const t = await systemTenant(db, shop.id, "monthly-close"), r = await c.core.door.command(t, "close_period", { period }, `close:${period}:1`);
  await c.core.door.answer(await shop.as("reviewer"), r.proposalId!, decision, decision === "reject" ? "not right" : "");
  return r.proposalId!;
}

describe("charging for accepted work", () => {
  it("charges one accepted month once, however often it is reported", async () => {
    const shop = await makeShop(), c = testCore();
    await takePaymentEvent(c.core, paidEvent(shop.id));
    const id = await closedMonth(c, shop, "2026-03");
    expect([await acceptResult(c.core, shop.id, id), await acceptResult(c.core, shop.id, id)]).toEqual([true, false]);
    await chargeResults(c.core, shop.id); await chargeResults(c.core, shop.id);
    expect([...c.paid.meter]).toEqual([[`${shop.id}:close:2026-03`, `cus_${shop.id}`]]);
    expect(c.paid.calls()).toBe(1);
  });
  it("when we die between reporting and marking, the report goes again with the same ID", async () => {
    const shop = await makeShop(), c = testCore();
    await takePaymentEvent(c.core, paidEvent(shop.id));
    await acceptResult(c.core, shop.id, await closedMonth(c, shop, "2026-03"));
    await chargeResults(c.core, shop.id);
    await admin("UPDATE billable_results SET charged_at = NULL WHERE company_id = $1", [shop.id]);
    await chargeResults(c.core, shop.id);
    expect([c.paid.calls(), c.paid.meter.size]).toEqual([2, 1]); // the processor counts each ID once
  });
  it("never charges for a rejected month, for a pilot, or for anything but a month", async () => {
    const shop = await makeShop(), c = testCore();
    const pilot = await closedMonth(c, shop, "2026-02");
    expect(await acceptResult(c.core, shop.id, pilot)).toBe(false);
    await takePaymentEvent(c.core, paidEvent(shop.id));
    expect(await acceptResult(c.core, shop.id, await closedMonth(c, shop, "2026-03", "reject"))).toBe(false);
    const entry = await c.core.door.command(await shop.as("owner"), "post_entry", expense("5.00", { date: "2026-04-10" }), "entry-0001");
    expect(await acceptResult(c.core, shop.id, entry.proposalId!)).toBe(false);
    expect(await admin("SELECT 1 FROM billable_results WHERE company_id = $1", [shop.id])).toEqual([]);
  });
  it("one company's month is never on another's invoice", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), c = testCore();
    for (const s of [a, b]) await takePaymentEvent(c.core, paidEvent(s.id));
    const mine = await closedMonth(c, a, "2026-03");
    expect(await acceptResult(c.core, b.id, mine)).toBe(false);
    await acceptResult(c.core, a.id, mine);
    for (const s of [a, b]) await chargeResults(c.core, s.id);
    expect([...c.paid.meter.values()]).toEqual([`cus_${a.id}`]);
    expect((await billingView(c.core, await b.as("owner"))).results).toEqual([]);
    await expect(openDispute(c.core, await b.as("owner"), "close:2026-03", "not ours at all")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("an upheld dispute gives the money back once, and a month not yet charged is never charged", async () => {
    const shop = await makeShop(), c = testCore(), owner = await shop.as("owner");
    await takePaymentEvent(c.core, paidEvent(shop.id));
    for (const p of ["2026-02", "2026-03"]) await acceptResult(c.core, shop.id, await closedMonth(c, shop, p));
    const early = await openDispute(c.core, owner, "close:2026-03", "The rent is in the wrong month.");
    await chargeResults(c.core, shop.id);
    expect([...c.paid.meter.keys()]).toEqual([`${shop.id}:close:2026-02`]); // the disputed one waits
    expect(await decideDispute(c.core, shop.id, early.id, "upheld", "operator:test", "the customer is right")).toEqual({ state: "credited", credited: false });
    const late = await openDispute(c.core, owner, "close:2026-02", "Sales are missing.");
    expect(await decideDispute(c.core, shop.id, late.id, "upheld", "operator:test", "the customer is right")).toEqual({ state: "credited", credited: true });
    await expect(decideDispute(c.core, shop.id, late.id, "upheld", "operator:test", "again")).rejects.toMatchObject({ code: "CONFLICT" });
    await chargeResults(c.core, shop.id);
    expect([[...c.paid.credits.values()], c.paid.meter.size]).toEqual([[Number(PRICE.perAcceptedClose) * 100], 1]);
    expect(await admin("SELECT count(*)::int AS n FROM outbox WHERE company_id = $1 AND topic = 'result.rejected'", [shop.id])).toEqual([{ n: 2 }]);
  });
  it("a refused dispute leaves the month as it was, and it is then charged", async () => {
    const shop = await makeShop(), c = testCore();
    await takePaymentEvent(c.core, paidEvent(shop.id));
    await acceptResult(c.core, shop.id, await closedMonth(c, shop, "2026-03"));
    const d = await openDispute(c.core, await shop.as("owner"), "close:2026-03", "I changed my mind.");
    await decideDispute(c.core, shop.id, d.id, "refused", "operator:test", "the month is right");
    await chargeResults(c.core, shop.id);
    expect([c.paid.meter.size, c.paid.credits.size]).toEqual([1, 0]);
  });
});

describe("a company that hasn't paid", () => {
  it("can read, answer and approve, and can't start new work in any way", async () => {
    const shop = await makeShop(), c = testCore(), owner = await shop.as("owner"), asked = await c.core.door.command(owner, "post_entry", expense("900.00"), "before-001");
    const { question_id } = (await c.use(owner, "ask_owner", { period: "2026-03", question: "What was this for?" })).data as any;
    await setPlan(shop, "none");
    for (const [name, input] of [["post_entries", { entry: expense("5.00") }], ["record_expense", { supplier: "Paper Barn", date: "2026-03-10", total: "5.00", currency: "USD" }], ["start_close", { period: "2026-03" }]] as const)
      for (const who of [owner, await shop.as("owner", "ai-app"), await shop.as("owner", "bookkeeper")]) await expect(c.use(who, name, input)).rejects.toMatchObject({ code: "PAYMENT_REQUIRED", message: expect.stringContaining("https://ledger.test/billing") });
    await admin("UPDATE companies SET auto_close = true WHERE company_id = $1", [shop.id]);
    await expect(startDueCloses(c.core, shop.id, new Date("2026-04-02"))).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
    expect(c.started).toEqual([]);
    expect((await c.use(owner, "list_transactions", { period: "2026-03" })).text).toContain("2026-03");
    expect((await c.use(owner, "answer_question", { question_id, answer: "Paper" })).data.saved).toBe(true);
    const { answerRequest } = await import("../../src/core/approvals.ts");
    expect((await answerRequest(c.core, await shop.as("reviewer"), asked.proposalId!, "approve")).status).toBe("committed");
  });
  it("pays on the processor's page, and works again when the signed event arrives, once", async () => {
    const shop = await makeShop(), other = await makeShop("Other"), c = testCore(), e = paidEvent(shop.id);
    for (const s of [shop, other]) await setPlan(s, "none");
    await expect(startCheckout(c.core, await shop.as("reviewer"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await startCheckout(c.core, await shop.as("owner"))).toEqual({ url: `https://pay.test/${shop.id}` });
    expect([await takePaymentEvent(c.core, e), await takePaymentEvent(c.core, e)]).toEqual([true, false]);
    await expect(requirePaid(db, shop.id, "x")).resolves.toBeUndefined();
    await expect(requirePaid(db, other.id, "x")).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
    await admin("UPDATE billing_accounts SET paid_until = now() - interval '1 minute' WHERE company_id = $1", [shop.id]);
    await expect(requirePaid(db, shop.id, "x")).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
    await takePaymentEvent(c.core, paidEvent(shop.id));
    await takePaymentEvent(c.core, cancelled(shop.id));
    await expect(requirePaid(db, shop.id, "x")).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
  });
});

describe("what Stripe really sends", () => {
  const daysLeft = async (shop: Shop) => Number((await admin("SELECT extract(epoch FROM paid_until - now()) / 86400 AS d FROM billing_accounts WHERE company_id = $1", [shop.id]))[0]!.d);
  it("the plan starts only when the first month is really paid, whichever event comes first", async () => {
    for (const order of [["checkout", "invoice"], ["invoice", "checkout"]]) {
      const shop = await makeShop(), c = testCore();
      await setPlan(shop, "none");
      await takePaymentEvent(c.core, signedUp(shop.id, undefined, undefined, "unpaid")); // a slow way to pay: nothing has arrived yet
      await expect(requirePaid(db, shop.id, "x")).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
      for (const e of order) await takePaymentEvent(c.core, e === "invoice" ? firstInvoice(shop.id) : signedUp(shop.id, undefined, undefined, "unpaid"));
      await expect(requirePaid(db, shop.id, "x")).resolves.toBeUndefined();
    }
  });
  it("the first payment becomes credit once, so the first accepted month costs nothing more", async () => {
    const shop = await makeShop(), c = testCore(), first = firstInvoice(shop.id);
    for (const e of [signedUp(shop.id), first, { ...first, id: "evt_sent_again_with_another_id" }]) await takePaymentEvent(c.core, e);
    expect([...c.paid.credits]).toEqual([[`prepaid:${shop.id}:in_${shop.id}`, FIRST]]);
    await acceptResult(c.core, shop.id, await closedMonth(c, shop, "2026-03"));
    await chargeResults(c.core, shop.id);
    expect([c.paid.meter.size, c.paid.credits.size]).toEqual([1, 1]); // one charge, and one credit that pays for it
  });
  it("leaving before any month was accepted gives the first payment back once, and not after one was", async () => {
    const [left, stayed, upheld] = [await makeShop("Left"), await makeShop("Stayed"), await makeShop("Upheld")], c = testCore();
    for (const s of [left, stayed, upheld]) for (const e of [signedUp(s.id), firstInvoice(s.id)]) await takePaymentEvent(c.core, e);
    for (const s of [stayed, upheld]) await acceptResult(c.core, s.id, await closedMonth(c, s, "2026-03"));
    const d = await openDispute(c.core, await upheld.as("owner"), "close:2026-03", "Sales are missing.");
    await decideDispute(c.core, upheld.id, d.id, "upheld", "operator:test", "the customer is right");
    await takePaymentEvent(c.core, cancelled(left.id, "sub_an_old_one"));
    expect(c.paid.refunds.size).toBe(0);
    for (const s of [left, left, stayed, upheld]) await takePaymentEvent(c.core, cancelled(s.id));
    expect([...c.paid.refunds.values()].sort()).toEqual([`in_${left.id}`, `in_${upheld.id}`].sort());
    expect(c.paid.credits.get(`prepaid-back:${left.id}:in_${left.id}`)).toBe(-FIRST); // not twice: our credit goes first
    for (const e of [signedUp(left.id, "sub_back"), firstInvoice(left.id, "in_back"), cancelled(left.id, "sub_back")]) await takePaymentEvent(c.core, e);
    expect([...c.paid.refunds.values()]).toContain("in_back"); // they came back, paid again, and left again
  });
  // Found on 2026-12-14 in Stripe's sandbox: our key wasn't allowed to refund, and nobody would have known.
  it("a refund the payment company refuses is told to a person once, and still happens when they send the event again", async () => {
    const shop = await makeShop("Left"), c = testCore(), allowed = c.paid.port.refund, told = () => admin("SELECT body->>'what' AS what FROM outbox WHERE company_id = $1 AND topic = 'billing.person_needed'", [shop.id]);
    for (const e of [signedUp(shop.id), firstInvoice(shop.id)]) await takePaymentEvent(c.core, e);
    const leave = cancelled(shop.id);
    c.paid.port.refund = async () => { throw new Error("more_permissions_required"); };
    for (let i = 0; i < 2; i++) await expect(takePaymentEvent(c.core, leave)).rejects.toThrow("more_permissions_required");
    expect(await told()).toEqual([{ what: "refund_failed" }]);
    c.paid.port.refund = allowed;
    expect(await takePaymentEvent(c.core, leave)).toBe(true);
    expect([...c.paid.refunds.values()]).toEqual([`in_${shop.id}`]);
    expect(c.paid.credits.get(`prepaid-back:${shop.id}:in_${shop.id}`)).toBe(-FIRST);
  });
  it("a paid first month turns the plan on, and that month can then be charged", async () => {
    const shop = await makeShop(), c = testCore();
    await setPlan(shop, "none");
    await takePaymentEvent(c.core, signedUp(shop.id));
    await expect(requirePaid(db, shop.id, "x")).resolves.toBeUndefined();
    expect(await acceptResult(c.core, shop.id, await closedMonth(c, shop, "2026-03"))).toBe(true);
    expect(await chargeResults(c.core, shop.id)).toBe(1);
  });
  it("an invoice for the month just ended covers the month that follows, and not much longer", async () => {
    const shop = await makeShop(), c = testCore();
    await takePaymentEvent(c.core, signedUp(shop.id, undefined, at(-31)));
    await takePaymentEvent(c.core, paidEvent(shop.id));
    expect(await daysLeft(shop)).toBeGreaterThan(30);
    expect(await daysLeft(shop)).toBeLessThan(35);
  });
  it("the grace is three days after the next invoice is due, also around short months", async () => {
    for (const [invoiced, until] of [["2099-01-15", "2099-02-18"], ["2099-01-30", "2099-03-03"], ["2099-01-31", "2099-03-03"], ["2099-02-28", "2099-04-03"], ["2099-12-13", "2100-01-16"]] as const) {
      const shop = await makeShop(), c = testCore();
      await takePaymentEvent(c.core, paidEvent(shop.id, undefined, Date.parse(`${invoiced}T10:00:00Z`) / 1000));
      expect([invoiced, (await billingView(c.core, await shop.as("owner"))).paid_until]).toEqual([invoiced, `${until}T10:00:00.000Z`]);
    }
  });
  it("when the invoice is never paid, new work stops three days after it was due", async () => {
    const shop = await makeShop(), c = testCore();
    await takePaymentEvent(c.core, signedUp(shop.id, undefined, at(-40)));
    await expect(requirePaid(db, shop.id, "x")).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
  });
  it("the last invoice, paid after the plan ended, doesn't turn the plan on again", async () => {
    const shop = await makeShop(), c = testCore();
    for (const e of [signedUp(shop.id), cancelled(shop.id), paidEvent(shop.id)]) await takePaymentEvent(c.core, e);
    await expect(requirePaid(db, shop.id, "x")).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
    await takePaymentEvent(c.core, signedUp(shop.id, "sub_they_came_back"));
    await expect(requirePaid(db, shop.id, "x")).resolves.toBeUndefined();
  });
  it("an event about a company we don't know is ignored, and never fails", async () => {
    const c = testCore();
    for (const e of [signedUp("co_of_another_project"), paidEvent("co_of_another_project"), cancelled("co_of_another_project")]) expect(await takePaymentEvent(c.core, e)).toBe(false);
  });
  it("a company with a plan can't start a second one, which would charge each month twice", async () => {
    const shop = await makeShop(), c = testCore(), owner = await shop.as("owner");
    await takePaymentEvent(c.core, signedUp(shop.id));
    await expect(startCheckout(c.core, owner)).rejects.toMatchObject({ code: "CONFLICT" });
    await takePaymentEvent(c.core, cancelled(shop.id, "sub_an_old_one")); // an old subscription ends, the current one doesn't
    await expect(requirePaid(db, shop.id, "x")).resolves.toBeUndefined();
    await takePaymentEvent(c.core, cancelled(shop.id));
    await expect(startCheckout(c.core, owner)).resolves.toMatchObject({ url: expect.any(String) });
  });
});

describe("the payment adapter", () => {
  it("refuses a live key, and sends what Stripe's API expects", async () => {
    expect(() => stripe({ secretKey: "sk_live_x", priceId: "p", meterEvent: "m" })).toThrow("test-mode");
    const send = vi.fn(async (_url: string, init?: RequestInit) => Response.json(init?.method === "POST" ? { url: "https://checkout.test/1", id: "cbtxn_1" } : { data: [], has_more: false })), s = stripe({ secretKey: "sk_test_x", priceId: "price_1", meterEvent: "accepted_close", fetch: send as never });
    await s.checkout({ companyId: "co_a", customer: null, returnTo: "https://l.test/billing", key: "k1" });
    await s.reportResult({ customer: "cus_1", id: "co_a:close:2026-03", at: new Date(0) });
    await s.credit({ customer: "cus_1", amountMinor: 4900, currency: "USD", reason: "r", key: "k2" });
    const sent = (send.mock.calls as unknown as [string, RequestInit][]).filter(([, init]) => init.method === "POST").map(([url, init]) => [url.slice(26), Object.fromEntries(init.body as URLSearchParams), (init.headers as Record<string, string>)["idempotency-key"]] as const);
    expect(sent[0]).toEqual(["checkout/sessions", expect.objectContaining({ client_reference_id: "co_a", "subscription_data[metadata][company_id]": "co_a", "line_items[0][price]": "price_1", "line_items[1][price_data][unit_amount]": "900000", "line_items[1][price_data][currency]": "pkr" }), "k1"]);
    expect(sent[1]).toEqual(["billing/meter_events", expect.objectContaining({ identifier: "co_a:close:2026-03", "payload[value]": "1" }), "meter:co_a:close:2026-03"]);
    expect(sent[2]).toEqual(["customers/cus_1/balance_transactions", { amount: "-4900", currency: "usd", description: "r", "metadata[key]": "k2" }, "k2"]);
  });
  it("refunds the card that paid an invoice, and says so when there was none", async () => {
    const answers = [{ payments: { data: [{ payment: { type: "payment_intent", payment_intent: "pi_1" } }] } }, { id: "re_1" }, { payments: { data: [] } }], send = vi.fn(async () => Response.json(answers.shift())), s = stripe({ secretKey: "sk_test_x", priceId: "p", meterEvent: "m", fetch: send as never });
    expect(await s.refund({ invoice: "in_1", key: "k" })).toEqual({ ref: "re_1" });
    const [, refund] = send.mock.calls as unknown as [string, RequestInit][];
    expect([refund![0].slice(26), Object.fromEntries(refund![1].body as URLSearchParams), (refund![1].headers as Record<string, string>)["idempotency-key"]]).toEqual(["refunds", { payment_intent: "pi_1", reason: "requested_by_customer" }, "k"]);
    await expect(s.refund({ invoice: "in_2", key: "k2" })).rejects.toThrow("no card payment");
  });
  it("reads an event only with a fresh, right signature", async () => {
    const raw = JSON.stringify(paidEvent("co_a")), good = await signPaymentEvent(raw, "secret"), old = await signPaymentEvent(raw, "secret", Math.floor(Date.now() / 1000) - 600);
    expect((await readPaymentEvent(raw, good, "secret"))?.type).toBe("invoice.paid");
    for (const [body, header, secret] of [[raw, old, "secret"], [raw, good, "other"], [`${raw} `, good, "secret"], [raw, null, "secret"]] as const) expect(await readPaymentEvent(body, header, secret)).toBeNull();
  });
});
