// Makes what the product needs in a Stripe sandbox: one meter, one product and one price, from PRICE in plans.ts.
// Run it again at any time: what exists is found, not made twice. It refuses a key that could touch real money.
//   node --env-file=.env.stripe scripts/stripe-setup.ts
// It prints the line for STRIPE_PRICE_ID.
import { PRICE } from "../src/billing/plans.ts";

const key = process.env.STRIPE_SECRET_KEY ?? "", METER = "accepted_close"; // the name env.ts reports
if (!/^[sr]k_test_/.test(key)) throw new Error("Put a Stripe test key in STRIPE_SECRET_KEY. A live key is refused.");
async function ask(path: string, form?: Record<string, string>): Promise<any> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, { method: form ? "POST" : "GET", headers: { authorization: `Bearer ${key}`, "content-type": "application/x-www-form-urlencoded" }, body: form ? new URLSearchParams(form) : undefined });
  const body = (await r.json()) as any;
  if (!r.ok) throw new Error(`Stripe refused ${path.split("?")[0]}: ${body.error?.code ?? r.status}`);
  return body;
}
const [whole, cents = ""] = PRICE.perAcceptedClose.split("."), minor = `${whole}${cents.padEnd(2, "0")}`, lookup = `accepted-close-${PRICE.currency.toLowerCase()}-${minor}`;
const meter = (await ask("billing/meters?status=active&limit=100")).data.find((m: { event_name: string }) => m.event_name === METER)
  ?? await ask("billing/meters", { display_name: "Accepted monthly closes", event_name: METER, "default_aggregation[formula]": "sum", "customer_mapping[type]": "by_id", "customer_mapping[event_payload_key]": "stripe_customer_id", "value_settings[event_payload_key]": "value" });
let price = (await ask(`prices?active=true&lookup_keys[]=${lookup}`)).data[0];
if (!price) {
  const product = (await ask("products?active=true&limit=100")).data.find((p: { metadata: { app?: string } }) => p.metadata.app === "ledger-desk")
    ?? await ask("products", { name: "Ledger Desk: an accepted monthly close", "metadata[app]": "ledger-desk" });
  price = await ask("prices", { product: product.id, currency: PRICE.currency.toLowerCase(), unit_amount: minor, lookup_key: lookup, "recurring[interval]": "month", "recurring[usage_type]": "metered", "recurring[meter]": meter.id });
}
console.log(`${PRICE.currency} ${PRICE.perAcceptedClose} for each accepted close.\nSTRIPE_PRICE_ID=${price.id}`);
