// Found on 2026-12-22 by a second review: ways the books could say something the bank never did, or get stuck for good.
import { describe, expect, it } from "vitest";
import { closePass, requestSignOff } from "../../src/workflows/close-steps.ts";
import { answerFrom } from "../../src/tools/books.ts";
import { saveQuestion } from "../../src/tools/index.ts";
import { admin, expense, makeShop, CHART } from "../support/seed.ts";
import { testCore } from "../support/core.ts";

const bankLine = async (company: string, amount: string, date = "2026-03-10", id = "b1") =>
  (await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,$2,$3,'PAPER BARN',$4,'USD') RETURNING id", [company, id, date, amount]))[0]!.id as string;

describe("an entry for a bank line shows the money the bank shows", () => {
  it.each([["a different amount", "-5000.00", "50.00", "USD"], ["the money going the other way", "50.00", "50.00", "USD"], ["another currency", "-50.00", "50.00", "EUR"]])("is refused with %s", async (_why, bank, amount, currency) => {
    const shop = await makeShop(), c = testCore(), line = await bankLine(shop.id, bank);
    const lines = [{ account: "6100", amount, currency }, { account: "1000", amount: `-${amount}`, currency }];
    const r = await c.core.door.command(await shop.as("owner"), "post_entry", expense(amount, { bankLineId: line, lines }), "mismatch-1");
    expect(r).toMatchObject({ status: "denied", message: expect.stringContaining("bank line") });
  });
  it("waits for a person when the entry is dated in another month than the bank line", async () => {
    const shop = await makeShop(), c = testCore(), line = await bankLine(shop.id, "-42.50", "2026-03-30");
    const r = await c.core.door.command(await shop.as("owner"), "post_entry", expense("42.50", { date: "2026-04-01", bankLineId: line }), "month-001");
    expect(r).toMatchObject({ status: "needs_approval", reasons: expect.arrayContaining([expect.stringContaining("another month")]) });
  });
  it("is not matched to money received from a customer account instead of the bank", async () => {
    const shop = await makeShop(), c = testCore(), line = await bankLine(shop.id, "500.00");
    const [e] = await admin("INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,'2026-03-10','m','Customer','e1') RETURNING id", [shop.id]);
    await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,'1200',500,'USD'),($1,$2,2,'4000',-500,'USD')", [shop.id, e!.id]);
    const r = await c.core.door.command(await shop.as("owner"), "match_bank_line", { bankLineId: line, entryId: e!.id }, "match-ar-1");
    expect(r.status).toBe("denied");
  });
});

it("cash change counts the bank account, not what customers still owe, when no account is marked as a bank", () => {
  const sale = { id: "1", date: "2026-03-10", memo: "credit sale", counterparty: "A", documentId: null, bankLineId: null, lines: [{ account: "1200", amount: "500.00", currency: "USD" }, { account: "4000", amount: "-500.00", currency: "USD" }] };
  expect(answerFrom({ measure: "cash_change", from: "2026-03-01", to: "2026-03-31", group_by: "none" } as never, CHART, [sale], true).totals).toEqual([]);
});

it("a month that has not ended can't be closed", async () => {
  const shop = await makeShop(), c = testCore(), period = new Date().toISOString().slice(0, 7);
  const r = await c.core.door.command(await shop.as("reviewer"), "close_period", { period }, "future-01");
  expect(r).toMatchObject({ status: "denied", message: expect.stringContaining("hasn't ended") });
});

it("a sign-off that was rejected can be asked for again when the close is restarted", async () => {
  const shop = await makeShop(), c = testCore(), job = crypto.randomUUID();
  await closePass(c.core, shop.id, "2026-03", job);
  const first = await requestSignOff(c.core, shop.id, "2026-03", 1, job);
  await c.core.door.answer(await shop.as("reviewer"), first.proposalId!, "reject", "Not yet");
  const again = await requestSignOff(c.core, shop.id, "2026-03", 1, job);
  expect([again.status, again.proposalId === first.proposalId]).toEqual(["needs_approval", false]);
});

it("a request nobody answered in time is ended by the schedule, so it stops holding its bank line", async () => {
  const shop = await makeShop(), c = testCore(), line = await bankLine(shop.id, "-900.00"), owner = await shop.as("owner");
  const asked = await c.core.door.command(owner, "post_entry", expense("900.00", { bankLineId: line }), "expire-01");
  await admin("UPDATE proposals SET expires_at = now() - interval '1 minute' WHERE id = $1", [asked.proposalId]);
  expect((await admin("SELECT companies_with_work() AS id")).map((r) => r.id)).toContain(shop.id);
  await c.core.door.reconcile(shop.id);
  expect((await admin("SELECT state FROM proposals WHERE id = $1", [asked.proposalId]))[0]!.state).toBe("EXPIRED");
  expect((await c.core.door.command(owner, "post_entry", expense("900.00", { bankLineId: line }), "expire-02")).status).toBe("needs_approval");
});

it("a refusal that reopens a question forgets the account that was refused", async () => {
  const shop = await makeShop(), c = testCore(), line = await bankLine(shop.id, "-10.00"), owner = await shop.as("owner");
  const ask = (reason?: string) => saveQuestion(c.core, owner, { period: "2026-03", bankLineId: line, by: "test", question: "What was it?", ...(reason ? { reason } : {}) });
  const id = await ask();
  await c.use(owner, "answer_question", { question_id: id, answer: "Supplies", account: "6100" });
  await ask("Not approved: wrong account");
  expect((await admin("SELECT suggested_account, answer FROM questions WHERE id = $1", [id]))[0]).toEqual({ suggested_account: null, answer: null });
});
