// What a company that hasn't paid gets when it installs the plugin and calls everything (steps 37 and 40).
import { beforeEach, expect, it } from "vitest";
import { admin, expense, makeShop } from "../support/seed.ts";
import { connect, textOf, token } from "./connect.ts";
import { script } from "./main.ts";

beforeEach(() => { script.steps = []; script.seen = []; });
const count = async (company: string) => (await admin("SELECT (SELECT count(*) FROM proposals WHERE company_id = $1)::int AS requests, (SELECT count(*) FROM entries WHERE company_id = $1)::int AS entries, (SELECT count(*) FROM close_jobs WHERE company_id = $1)::int AS closes, (SELECT count(*) FROM usage_rows WHERE company_id = $1)::int AS model_calls", [company]))[0];
const WORK: [string, Record<string, unknown>][] = [["start_close", { period: "2026-03" }], ["post_entries", { entry: expense("42.50") }], ["record_expense", { supplier: "Paper Barn", date: "2026-03-10", total: "42.50", currency: "USD" }]];

it("no paid work without a plan, through any tool the plugin opens, and the same calls work once it has one", async () => {
  const shop = await makeShop();
  await admin("UPDATE companies SET plan = 'none' WHERE company_id = $1", [shop.id]);
  const app = await connect(await token(shop, "owner")), before = await count(shop.id);
  expect(before).toEqual({ requests: 0, entries: 0, closes: 0, model_calls: 0 });
  for (const [name, args] of WORK) {
    const r = await app.callTool({ name, arguments: args });
    expect([name, r.isError, textOf(r)]).toEqual([name, true, expect.stringMatching(/\/billing.*PAYMENT_REQUIRED/s)]);
  }
  // Every other tool, with whatever it takes: some answer and some refuse, and none does work.
  for (const tool of (await app.listTools()).tools) if (!WORK.some(([n]) => n === tool.name)) await app.callTool({ name: tool.name, arguments: { period: "2026-03", measure: "spending", from: "2026-03-01", to: "2026-03-31", compared_with: "2026-02" } }).catch(() => undefined);
  expect(await count(shop.id)).toEqual(before);
  // What the commands read stays open, so nobody is locked out of their own books.
  for (const [name, args] of [["close_status", { period: "2026-03" }], ["list_questions", { period: "2026-03" }]] as const) expect((await app.callTool({ name, arguments: args })).isError).toBeFalsy();
  // The name of the plan isn't enough: with no payment recorded, work is still refused.
  await admin("UPDATE companies SET plan = 'standard' WHERE company_id = $1", [shop.id]);
  expect(textOf(await app.callTool({ name: "start_close", arguments: { period: "2026-03" } }))).toContain("PAYMENT_REQUIRED");
  await admin("INSERT INTO billing_accounts (company_id, paid_until) VALUES ($1, now() + interval '30 days') ON CONFLICT (company_id) DO UPDATE SET paid_until = excluded.paid_until", [shop.id]);
  for (const [name, args] of WORK) { const r = await app.callTool({ name, arguments: args }); expect([name, textOf(r), r.isError ?? false]).toEqual([name, expect.any(String), false]); }
});
