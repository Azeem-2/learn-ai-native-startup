// The findings of 22 December that were still open: each one reproduced before it is fixed.
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { disconnectApps } from "../../src/auth/auth.ts";
import { stripe } from "../../src/billing/payments.ts";
import { createApiKey, revokeApiKey, tenantFromApiKey } from "../../src/api/keys.ts";
import { exportFile } from "../../src/api/export.ts";
import { giveFeedback } from "../../src/support/feedback.ts";
import { answerFrom } from "../../src/tools/books.ts";
import { testCore } from "../support/core.ts";
import { systemTenant } from "../../src/core/tenant.ts";
import { admin, CHART, DATABASE_URL, db, expense, makeShop } from "../support/seed.ts";

const line = (id: string, date: string) => ({ sourceId: id, date, description: "PAPER BARN", amount: "-10.00", currency: "USD", reference: null });
const bankLine = async (company: string, date = "2026-03-10", id = "b1") =>
  (await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,$2,$3,'PAPER BARN',-10,'USD') RETURNING id", [company, id, date]))[0]!.id as string;
const close = (company: string, period: string) => admin("INSERT INTO periods (company_id, period, closed_at, close_key) VALUES ($1,$2, now(), 'k')", [company, period]);

it("a passing database error doesn't leave a bank file failed for good", async () => {
  const shop = await makeShop(), c = testCore(), owner = await shop.as("owner"), input = { lines: [line("t1", "2026-03-10")] };
  await admin("CREATE FUNCTION blip() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'try later' USING ERRCODE = '40001'; END $$");
  await admin("CREATE TRIGGER blip BEFORE INSERT ON bank_lines FOR EACH ROW EXECUTE FUNCTION blip()");
  const first = await c.core.door.command(owner, "import_bank_lines", input, "bank-file:blip:0");
  await admin("DROP TRIGGER blip ON bank_lines"); await admin("DROP FUNCTION blip()");
  expect(first.status).toBe("failed");
  expect(await c.core.door.command(owner, "import_bank_lines", input, "bank-file:blip:0")).toMatchObject({ status: "committed", result: { added: 1 } });
});

describe("bank lines and a closed month", () => {
  it("holds a new line dated in a closed month, and adds nothing", async () => {
    const shop = await makeShop(), c = testCore(), owner = await shop.as("owner");
    await close(shop.id, "2026-03");
    const r = await c.core.door.command(owner, "import_bank_lines", { lines: [line("n1", "2026-04-02"), line("n2", "2026-03-30")] }, "import-closed-1");
    expect(r).toMatchObject({ status: "failed", message: expect.stringContaining("2026-03 is closed") });
    expect(await admin("SELECT 1 FROM bank_lines WHERE company_id = $1", [shop.id])).toEqual([]);
  });
  it("still takes a file that only repeats lines a closed month already has", async () => {
    const shop = await makeShop(), c = testCore(), owner = await shop.as("owner");
    await bankLine(shop.id, "2026-03-10", "old");
    await close(shop.id, "2026-03");
    const r = await c.core.door.command(owner, "import_bank_lines", { lines: [line("old", "2026-03-10"), line("new", "2026-04-02")] }, "import-closed-2");
    expect(r).toMatchObject({ status: "committed", result: { added: 1 } });
  });
  it("doesn't close a month when a line arrived after the sign-off was asked for", async () => {
    const shop = await makeShop(), c = testCore();
    const asked = await c.core.door.command(await shop.as("owner"), "close_period", { period: "2026-03" }, "close-race-1");
    await bankLine(shop.id);
    const r = await c.core.door.answer(await shop.as("reviewer"), asked.proposalId!, "approve");
    expect(r.status).not.toBe("committed");
    expect(await admin("SELECT 1 FROM periods WHERE company_id = $1 AND closed_at IS NOT NULL", [shop.id])).toEqual([]);
  });
});

it("whoever chose the account by answering can't also approve it, while someone else can", async () => {
  const shop = await makeShop(), c = testCore(), id = await bankLine(shop.id), reviewer = await shop.as("reviewer"), owner = await shop.as("owner");
  await admin("INSERT INTO questions (company_id, period, bank_line_id, question, answer, suggested_account, answered_by, answered_at) VALUES ($1,'2026-03',$2,'What was it?','Supplies','6100',$3, now())", [shop.id, id, reviewer.userId]);
  const asked = await c.core.door.command(await systemTenant(db, shop.id, "close"), "post_entry", expense("10.00", { bankLineId: id, counterparty: "A New Payee" }), "self-pick-1");
  expect(asked.status).toBe("needs_approval");
  await expect(c.core.door.answer(reviewer, asked.proposalId!, "approve")).rejects.toThrow(/chose the account/);
  expect((await c.core.door.answer(owner, asked.proposalId!, "approve")).status).toBe("committed");
});

it("revoking an API key withdraws what it was waiting for", async () => {
  const shop = await makeShop(), c = testCore(), owner = await shop.as("owner");
  const { id, key } = await createApiKey(c.core, owner, { name: "till", role: "reviewer", days: 5 });
  const asked = await c.core.door.command(await tenantFromApiKey(c.core, key), "post_entry", expense("10.00", { counterparty: "A New Payee" }), "key-post-1");
  expect(asked.status).toBe("needs_approval");
  await revokeApiKey(c.core, owner, id);
  expect((await c.core.door.answer(await shop.as("reviewer"), asked.proposalId!, "approve")).status).toBe("invalidated");
});

it("a person can send only so much feedback in a day", async () => {
  const shop = await makeShop(), c = testCore(), owner = await shop.as("owner");
  for (let i = 0; i < 20; i++) await giveFeedback(c.core, owner, { kind: "bug", text: `message ${i}`, about: null });
  await expect(giveFeedback(c.core, owner, { kind: "bug", text: "one more", about: null })).rejects.toThrow(/today/);
});

it("month answers say when entries in another currency were left out", () => {
  const entry = (currency: string) => ({ id: currency, date: "2026-03-10", memo: "m", counterparty: "A", documentId: null, bankLineId: null, lines: [{ account: "6100", amount: "5.00", currency }, { account: "1000", amount: "-5.00", currency }] });
  expect(answerFrom({ measure: "spending", from: "2026-03-01", to: "2026-03-31", group_by: "none" } as never, CHART, [entry("USD"), entry("EUR")], true).totals).toHaveLength(2);
});

it("the sign-off names the entries in another currency, which the totals don't include", async () => {
  const shop = await makeShop(), c = testCore();
  const [e] = await admin("INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,'2026-03-10','m','Abroad','eur-1') RETURNING id", [shop.id]);
  await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,'6100',5,'EUR'),($1,$2,2,'2000',-5,'EUR')", [shop.id, e!.id]);
  const r = await c.core.door.command(await shop.as("owner"), "close_period", { period: "2026-03" }, "close-eur-1");
  expect(r).toMatchObject({ status: "needs_approval", reasons: expect.arrayContaining([expect.stringContaining("another currency")]) });
});

it("a payment retried days later doesn't credit the customer twice", async () => {
  const made: Record<string, unknown>[] = [];
  const s = stripe({ secretKey: "sk_test_x", priceId: "p", meterEvent: "m", fetch: (async (_url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return Response.json({ data: made, has_more: false });
    const form = new URLSearchParams(String(init.body)), row = { id: `cbtxn_${made.length + 1}`, metadata: { key: form.get("metadata[key]") } };
    made.push(row);
    return Response.json(row);
  }) as never });
  const x = { customer: "cus_1", amountMinor: 100, currency: "PKR", reason: "dispute", key: "credit:r1" };
  expect([(await s.credit(x)).ref, (await s.credit(x)).ref, made.length]).toEqual(["cbtxn_1", "cbtxn_1", 1]);
});

it("a promotion disconnects the AI apps that were connected under the old role", async () => {
  const shop = await makeShop(), client = `https://app.example/${crypto.randomUUID()}`, pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
  await admin(`INSERT INTO auth."oauthClient" (id, "clientId", "redirectUris", "createdAt", "updatedAt") VALUES (gen_random_uuid()::text, $1, '[]', now(), now())`, [client]);
  for (const company of [shop.id, "co_elsewhere"]) await admin(`INSERT INTO auth."oauthConsent" (id, "clientId", "userId", "referenceId", scopes, "createdAt", "updatedAt") VALUES (gen_random_uuid()::text, $1, $2, $3, '[]', now(), now())`, [client, shop.people.viewer, company]);
  await disconnectApps(pool, shop.people.viewer, shop.id);
  await pool.end();
  expect(await admin(`SELECT "referenceId" FROM auth."oauthConsent" WHERE "userId" = $1`, [shop.people.viewer])).toEqual([{ referenceId: "co_elsewhere" }]);
});
