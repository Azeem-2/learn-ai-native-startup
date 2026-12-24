import { env } from "cloudflare:workers";
import { introspectWorkflowInstance } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { startClose } from "../../src/env.ts";
import { closeStatus } from "../../src/tools/status.ts";
import { answerRequest } from "../../src/core/approvals.ts";
import { closeId } from "../../src/workflows/monthly-close.ts";
import { admin, makeShop } from "../support/seed.ts";
import { bankLine, core } from "./support.ts";

const month = "2026-03";
async function shopWith(...lines: object[]) {
  const shop = await makeShop(), c = core(), owner = await shop.as("owner");
  await c.door.command(owner, "import_bank_lines", { lines }, `import-${shop.id}`);
  const requests = () => admin("SELECT id, operation FROM proposals WHERE company_id = $1 AND state = 'PENDING_APPROVAL'", [shop.id]);
  const until = async (n: number, operation: string) => { await vi.waitUntil(async () => (await requests()).filter((r) => r.operation === operation).length === n, { timeout: 30_000, interval: 250 }); return (await requests()).filter((r) => r.operation === operation); };
  return { shop, c, owner, until, start: () => startClose(env, c.db, owner, month) };
}

describe("the monthly close Workflow", () => {
  it("waits for people, closes the month, and starting it twice is one close", async () => {
    const { shop, c, until, start } = await shopWith(bankLine("b1", "Paper Barn", "-42.50"), bankLine("b2", "Corner Property", "-900.00"));
    expect([await start(), await start()]).toEqual([{ id: closeId(shop.id, month), started: true }, { id: closeId(shop.id, month), started: false }]);
    const reviewer = await shop.as("reviewer");
    const [rent] = await until(1, "post_entry");
    await answerRequest(c, reviewer, rent!.id, "approve");
    const [signOff] = await until(1, "close_period");
    await answerRequest(c, reviewer, signOff!.id, "approve");
    const run = await env.MONTHLY_CLOSE.get(closeId(shop.id, month));
    await vi.waitUntil(async () => (await run.status()).status === "complete", { timeout: 30_000, interval: 250 });
    expect((await run.status()).output).toEqual({ end: "closed", report: `company/${shop.id}/reports/${month}.json` });
    expect(await admin("SELECT 1 FROM entries WHERE company_id = $1", [shop.id])).toHaveLength(2);
    expect(await admin("SELECT 1 FROM outbox WHERE company_id = $1 AND topic = 'close.report_ready'", [shop.id])).toHaveLength(1);
    expect(await start()).toMatchObject({ started: false }); // a finished close stays finished
    await admin("INSERT INTO period_reopenings (company_id, reopen_key, period, was_closed_at, was_close_key, reason, evidence_ref) SELECT company_id, 'again-0001', period, closed_at, close_key, 'A bill came late', 'bill 7' FROM periods WHERE company_id = $1 AND period = $2", [shop.id, month]);
    await admin("UPDATE periods SET closed_at = NULL, close_key = NULL WHERE company_id = $1 AND period = $2", [shop.id, month]);
    expect([await start(), await start()]).toMatchObject([{ started: true }, { started: false }]); // opened again, so it runs once more
    await answerRequest(c, reviewer, (await until(1, "close_period"))[0]!.id, "approve");
    await vi.waitUntil(async () => (await run.status()).status === "complete", { timeout: 30_000, interval: 250 });
    expect((await run.status()).output).toEqual({ end: "closed", report: `company/${shop.id}/reports/${month}.json` });
    expect(await c.files.get(`company/${shop.id}/reports/${month}-v1.json`)).toBeTruthy(); // what the customer had before stays
    expect(await admin("SELECT 1 FROM proposals WHERE company_id = $1 AND operation = 'close_period' AND state = 'COMMITTED'", [shop.id])).toHaveLength(2);
    expect(await admin("SELECT closed_at IS NOT NULL AS closed FROM periods WHERE company_id = $1 AND period = $2", [shop.id, month])).toEqual([{ closed: true }]);
  });
  it("goes on when the last thing approved is a match", async () => {
    const { shop, c, owner, until, start } = await shopWith(bankLine("b1", "Paper Barn", "-42.50", "2026-03-30"));
    const [e] = await admin("INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,'2026-03-01','m','Paper Barn','e1') RETURNING id", [shop.id]);
    await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,'6100',42.5,'USD'),($1,$2,2,'1000',-42.5,'USD')", [shop.id, e!.id]);
    const [l] = await admin("SELECT id FROM bank_lines WHERE company_id = $1", [shop.id]);
    await c.door.command(owner, "match_bank_line", { bankLineId: l!.id, entryId: e!.id }, "far-apart-1"); // 29 days apart, so a reviewer decides
    await start();
    await vi.waitUntil(async () => (await admin("SELECT 1 FROM outbox WHERE company_id = $1 AND topic = 'close.waiting_for_you'", [shop.id])).length === 1, { timeout: 30_000, interval: 250 });
    const [match] = await until(1, "match_bank_line");
    await answerRequest(c, await shop.as("reviewer"), match!.id, "approve");
    await until(1, "close_period");
  });
  it("asks for the sign-off again at once when the books changed before the answer", async () => {
    const { shop, c, until, start } = await shopWith(bankLine("b1", "Paper Barn", "-42.50"));
    await start();
    const [first] = await until(1, "close_period");
    const [e] = await admin("INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,'2026-03-20','m','Late Invoice','e1') RETURNING id", [shop.id]);
    await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,'6100',77,'USD'),($1,$2,2,'1000',-77,'USD')", [shop.id, e!.id]);
    expect((await answerRequest(c, await shop.as("reviewer"), first!.id, "approve")).status).toBe("invalidated");
    const [again] = await until(1, "close_period");
    expect(JSON.stringify(await admin("SELECT result FROM proposals WHERE id = $1", [again!.id]))).toContain("1 entry on the bank account is not on the bank's statement: 2026-03-20, Late Invoice, 77.00 USD.");
  });
  it("ends in a clear state when the reviewer says no, and can start again", async () => {
    const { shop, c, until, start } = await shopWith(bankLine("b1", "Paper Barn", "-42.50"));
    await start();
    const [signOff] = await until(1, "close_period");
    await answerRequest(c, await shop.as("reviewer"), signOff!.id, "reject", "March rent is missing");
    const run = await env.MONTHLY_CLOSE.get(closeId(shop.id, month));
    await vi.waitUntil(async () => (await run.status()).status === "complete", { timeout: 30_000, interval: 250 });
    expect((await run.status()).output).toEqual({ end: "not_signed_off", report: null });
    expect(JSON.stringify(await c.db.tx(shop.id, (q) => q("SELECT * FROM case_texts WHERE company_id = $1", [shop.id])))).toContain("March rent is missing");
    expect(await start()).toMatchObject({ started: true });
  });
  it("when nobody ever answers, it stops and says the month isn't closed", async () => {
    const { shop, start } = await shopWith(bankLine("b1", "ZX 99 REF", "-18.00"));
    await using run = await introspectWorkflowInstance(env.MONTHLY_CLOSE, closeId(shop.id, month));
    await run.modify(async (m) => { for (let i = 1; i <= 12; i++) await m.forceEventTimeout({ name: `wait for people ${i}` }); });
    await start();
    await run.waitForStatus("complete");
    expect(await run.getOutput()).toEqual({ end: "timed_out", report: null });
    expect(await admin("SELECT closed_at FROM periods WHERE company_id = $1 AND closed_at IS NOT NULL", [shop.id])).toEqual([]);
  });
  it("retries a step that fails, and posts each line once", async () => {
    const { shop, until, start } = await shopWith(bankLine("b1", "Paper Barn", "-42.50"), bankLine("b2", "Paper Barn", "-7.00", "2026-03-20"));
    await using run = await introspectWorkflowInstance(env.MONTHLY_CLOSE, closeId(shop.id, month));
    await run.modify(async (m) => { await m.disableSleeps(); await m.disableRetryDelays(); await m.mockStepError({ name: "reconcile 1" }, new Error("the database went away"), 2); });
    await start();
    await until(1, "close_period");
    expect(await admin("SELECT 1 FROM entries WHERE company_id = $1", [shop.id])).toHaveLength(2);
  });
  it("refuses a run whose name doesn't match its company", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), id = `${closeId(a.id, month)}-x`;
    await env.MONTHLY_CLOSE.create({ id, params: { companyId: b.id, period: month, correlationId: "c" } });
    const run = await env.MONTHLY_CLOSE.get(id);
    await vi.waitUntil(async () => (await run.status()).status === "errored", { timeout: 30_000, interval: 250 });
  });
  it("stops before the sign-off when the person who started it loses the role, and another reviewer can start it again", async () => {
    const { shop, c, until } = await shopWith(bankLine("r1", "Corner Property", "-900.00"));
    await startClose(env, c.db, await shop.as("reviewer"), month);
    const [rent] = await until(1, "post_entry");
    await admin(`UPDATE auth.member SET role = 'viewer' WHERE "userId" = $1`, [shop.people.reviewer]);
    await answerRequest(c, await shop.as("owner"), rent!.id, "approve");
    const run = await env.MONTHLY_CLOSE.get(closeId(shop.id, month));
    await vi.waitUntil(async () => (await run.status()).status === "complete", { timeout: 30_000, interval: 250 });
    expect((await run.status()).output).toEqual({ end: "stopped", report: null });
    expect(await admin("SELECT 1 FROM proposals WHERE company_id = $1 AND operation = 'close_period'", [shop.id])).toEqual([]);
    expect((await closeStatus(c, await shop.as("owner"), month)).case_file.find((r) => r.topic === "status")!.text).toContain("no longer has the role");
    expect((await startClose(env, c.db, await shop.as("owner"), month)).started).toBe(true);
    await until(1, "close_period");
  });
});
