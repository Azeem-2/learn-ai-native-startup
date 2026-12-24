// The edge-case suite: what the monthly close does with a hard line. It runs in CI like the golden set.
// Every case is a draft until the expert confirms it, and the last test keeps that label honest.
import { describe, expect, it } from "vitest";
import { closePass } from "../../src/workflows/close-steps.ts";
import { testCore } from "../support/core.ts";
import { admin, makeShop } from "../support/seed.ts";
import file from "./cases.json" with { type: "json" };

interface Case { id: string; situation: string; period?: string; books?: string[][]; bank: string[][]; expect: { post?: string[][]; match?: string[]; ask?: string[]; wait?: string[] }; why: string; confirmed_by?: string; open_question?: boolean }
const cases = file.cases as Case[];

describe("edge cases (drafts, not yet confirmed by an expert)", () => {
  it.each(cases.map((c) => [c.id, c] as const))("%s", async (_id, c) => {
    const shop = await makeShop(), { core } = testCore(), owner = await shop.as("owner"), period = c.period ?? "2026-03";
    for (const [i, [name, account, amount, date]] of (c.books ?? []).entries()) {
      const r = await core.door.command(owner, "post_entry", { date, memo: "in the books", counterparty: name, lines: [{ account, amount, currency: "USD" }, { account: "1000", amount: `-${amount}`, currency: "USD" }] }, `books-000${i}`);
      if (r.status === "needs_approval") await core.door.answer(await shop.as("reviewer"), r.proposalId, "approve");
    }
    await core.door.command(owner, "import_bank_lines", { lines: c.bank.map(([description, amount, date, currency], i) => ({ sourceId: `l${i}`, description, amount, date: date ?? "2026-03-10", currency: currency ?? "USD" })) }, "import-0001");
    for (let i = 0; i < 2; i++) await closePass(core, shop.id, period, "edge"); // twice, because a close looks again every few days
    const did = {
      post: (await admin(`SELECT e.counterparty AS name, l.account_code AS account FROM entries e JOIN entry_lines l ON l.company_id = e.company_id AND l.entry_id = e.id AND l.account_code <> '1000' WHERE e.company_id = $1 AND e.memo <> 'in the books' ORDER BY 1`, [shop.id])).map((r) => [r.name, r.account]),
      match: (await admin("SELECT description FROM bank_lines WHERE company_id = $1 AND match_key IS NOT NULL ORDER BY 1", [shop.id])).map((r) => r.description),
      ask: (await admin("SELECT b.description FROM questions q JOIN bank_lines b ON b.company_id = q.company_id AND b.id = q.bank_line_id WHERE q.company_id = $1 AND q.answer IS NULL ORDER BY 1", [shop.id])).map((r) => r.description),
      wait: (await admin("SELECT payload->>'counterparty' AS name FROM proposals WHERE company_id = $1 AND state = 'PENDING_APPROVAL' ORDER BY 1", [shop.id])).map((r) => r.name),
    };
    expect(did, c.why).toEqual({ post: [], match: [], ask: [], wait: [], ...c.expect });
  });
  it("every case says why it is hard, and none claims an expert who hasn't seen it", () => {
    expect(cases.length).toBeGreaterThanOrEqual(20);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const c of cases) expect(c.why.length, c.id).toBeGreaterThan(30);
    if (cases.some((c) => !c.confirmed_by)) expect(file.status).toMatch(/^DRAFT/);
  });
});
