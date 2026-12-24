// The payment processor, behind one small port. Card details never reach us, the chat or a model: people pay
// on the processor's own page. This adapter speaks Stripe's HTTP API, in test mode until the founder goes live.
import { hmac, hmacMatches } from "../core/hash.ts";
import { minor, PRICE } from "./plans.ts";

export interface Payments {
  /** Opens a payment page and returns its address. The first month is paid there, and later ones by what was accepted. */
  checkout(x: { companyId: string; customer: string | null; returnTo: string; key: string }): Promise<{ url: string }>;
  /** Reports one accepted result. The same ID is counted once. */
  reportResult(x: { customer: string; id: string; at: Date }): Promise<void>;
  /** Gives money back on the next invoice. The same key credits once. */
  credit(x: { customer: string; amountMinor: number; currency: string; reason: string; key: string }): Promise<{ ref: string }>;
  /** Pays one paid invoice back to the card, whole. The same key refunds once. */
  refund(x: { invoice: string; key: string }): Promise<{ ref: string }>;
}
export interface StripeSettings { secretKey: string; priceId: string; meterEvent: string; fetch?: typeof fetch }

export function stripe(s: StripeSettings): Payments {
  if (!s.secretKey.startsWith("sk_test_") && !s.secretKey.startsWith("rk_test_")) throw new Error("Only a Stripe test-mode key is allowed until the founder goes live.");
  const ask = async (path: string, init: RequestInit): Promise<Record<string, any>> => {
    const r = await (s.fetch ?? fetch)(`https://api.stripe.com/v1/${path}`, { ...init, signal: AbortSignal.timeout(15_000) });
    const body = (await r.json()) as Record<string, any>;
    if (!r.ok) throw new Error(`Stripe refused ${path.split("?")[0]}: ${body.error?.code ?? r.status}`);
    return body;
  }, authorization = `Bearer ${s.secretKey}`;
  const post = (path: string, form: Record<string, string>, key: string) => ask(path, { method: "POST", headers: { authorization, "content-type": "application/x-www-form-urlencoded", "idempotency-key": key }, body: new URLSearchParams(form) });
  return {
    async checkout({ companyId, customer, returnTo, key }) {
      const r = await post("checkout/sessions", { mode: "subscription", "line_items[0][price]": s.priceId, "line_items[1][quantity]": "1", "line_items[1][price_data][currency]": PRICE.currency.toLowerCase(), "line_items[1][price_data][unit_amount]": String(minor(PRICE.perAcceptedClose)), "line_items[1][price_data][product_data][name]": "Your first month, paid now", success_url: `${returnTo}?paid=1`, cancel_url: returnTo, client_reference_id: companyId, "subscription_data[metadata][company_id]": companyId, ...(customer ? { customer } : {}) }, key);
      return { url: r.url as string };
    },
    async reportResult({ customer, id, at }) {
      await post("billing/meter_events", { event_name: s.meterEvent, identifier: id, timestamp: String(Math.floor(at.getTime() / 1000)), "payload[stripe_customer_id]": customer, "payload[value]": "1" }, `meter:${id}`);
    },
    async credit({ customer, amountMinor, currency, reason, key }) {
      // Stripe forgets an idempotency key after a day, so a later retry looks for what was already made.
      const path = `customers/${encodeURIComponent(customer)}/balance_transactions`;
      for (let after = ""; ; ) {
        const page = await ask(`${path}?limit=100${after}`, { headers: { authorization } }), rows = (page.data ?? []) as Record<string, any>[];
        const made = rows.find((x) => x.metadata?.key === key);
        if (made) return { ref: made.id as string };
        if (!page.has_more || !rows.length) break;
        after = `&starting_after=${encodeURIComponent(rows.at(-1)!.id)}`;
      }
      const r = await post(path, { amount: String(-amountMinor), currency: currency.toLowerCase(), description: reason, "metadata[key]": key }, key); // a negative amount is money owed to the customer
      return { ref: r.id as string };
    },
    async refund({ invoice, key }) {
      const paid = (await ask(`invoices/${encodeURIComponent(invoice)}?expand[]=payments`, { headers: { authorization } })).payments?.data?.[0]?.payment;
      if (typeof paid?.payment_intent !== "string") throw new Error("Stripe shows no card payment for this invoice.");
      return { ref: (await post("refunds", { payment_intent: paid.payment_intent, reason: "requested_by_customer" }, key)).id as string };
    },
  };
}
/** Checks the processor's signature on an event, and its age. */
export async function readPaymentEvent(raw: string, header: string | null, secret: string): Promise<{ id: string; type: string; data: { object: Record<string, any> } } | null> {
  const parts = (header ?? "").split(",").map((p) => p.trim().split("=")), at = parts.find(([k]) => k === "t")?.[1];
  if (!at || !/^\d{10}$/.test(at) || Math.abs(Date.now() / 1000 - Number(at)) > 300) return null;
  for (const [k, v] of parts) if (k === "v1" && v && (await hmacMatches(secret, `${at}.${raw}`, v))) return JSON.parse(raw);
  return null;
}
export const signPaymentEvent = async (raw: string, secret: string, at = Math.floor(Date.now() / 1000)) => `t=${at},v1=${await hmac(secret, `${at}.${raw}`)}`;
