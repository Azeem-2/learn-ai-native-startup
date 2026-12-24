// docs/typed-tools/compare-months.md, rule by rule.
import { describe, expect, it } from "vitest";
import { testCore } from "../support/core.ts";
import { expense, makeShop } from "../support/seed.ts";

async function shop(entries: [string, string, string, string, string?][]) {
  const s = await makeShop(), c = testCore(), owner = await s.as("owner"), reviewer = await s.as("reviewer");
  for (const [i, [date, name, account, amount, currency = "USD"]] of entries.entries()) {
    const r = await c.core.door.command(owner, "post_entry", { ...expense(amount), date, counterparty: name, lines: [{ account, amount, currency }, { account: "1000", amount: `-${amount}`, currency }] }, `entry-00${i}`);
    if (r.status === "needs_approval") await c.core.door.answer(reviewer, r.proposalId, "approve");
  }
  return { s, c, owner };
}
const ask = { measure: "spending", period: "2026-03", compared_with: "2026-02" };
const books = (period: string) => ({ measure: "spending", from: `${period}-01`, to: period === "2026-02" ? "2026-02-28" : "2026-03-31", group_by: "none" });

describe("compare_months", () => {
  it("says what changed in each account and who caused it, with the same figures as ask_books, and no model", async () => {
    const { c, owner } = await shop([["2026-02-10", "Paper Barn", "6100", "100.00"], ["2026-03-10", "Paper Barn", "6100", "40.00"], ["2026-03-11", "Pen Place", "6100", "90.00"], ["2026-02-01", "Corner Property", "6300", "150.00"], ["2026-03-01", "Corner Property", "6300", "150.00"]]);
    const r = await c.use(owner, "compare_months", ask), d = r.data as any;
    expect(d.totals).toEqual([{ currency: "USD", before: "250.00", after: "280.00", change: "30.00", percent: 12 }]);
    expect(d.accounts).toEqual([expect.objectContaining({ code: "6100", change: "30.00", percent: 30, because: [{ name: "Pen Place", change: "90.00" }, { name: "Paper Barn", change: "-60.00" }] })]); // the rent didn't change, so it isn't listed
    for (const [period, side] of [["2026-02", "before"], ["2026-03", "after"]] as const) expect(((await c.use(owner, "ask_books", books(period))).data as any).totals[0].amount).toBe(d.totals[0][side]);
    expect(r.text).toContain("up 30.00 (12%)");
  });
  it("keeps currencies apart, and gives no percentage when there was nothing before", async () => {
    const { c, owner } = await shop([["2026-02-10", "Paper Barn", "6100", "10.00"], ["2026-03-10", "Paper Barn", "6100", "10.00"], ["2026-03-10", "Paper Barn", "6100", "20.00", "EUR"]]);
    expect(((await c.use(owner, "compare_months", ask)).data as any).totals).toEqual([{ currency: "EUR", before: "0.00", after: "20.00", change: "20.00", percent: null }, { currency: "USD", before: "10.00", after: "10.00", change: "0.00", percent: 0 }]);
  });
  it("won't compare with an empty month, or with itself", async () => {
    const { c, owner } = await shop([["2026-03-10", "Paper Barn", "6100", "10.00"]]);
    expect((await c.use(owner, "compare_months", ask)).text).toContain("no spending entries for 2026-02");
    await expect(c.use(owner, "compare_months", { ...ask, compared_with: "2026-03" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
  it("hides owner-only accounts from everyone else, and says so", async () => {
    const { s, c, owner } = await shop([["2026-02-10", "Paper Barn", "6100", "10.00"], ["2026-03-10", "Paper Barn", "6100", "15.00"], ["2026-02-28", "Staff", "6900", "3000.00"], ["2026-03-31", "Staff", "6900", "4000.00"]]);
    const seen = await c.use(await s.as("viewer"), "compare_months", ask);
    expect(JSON.stringify(seen)).not.toMatch(/6900|Staff|3000|4000|1000/);
    expect((seen.data as any).hidden).toHaveLength(1);
    expect(((await c.use(owner, "compare_months", ask)).data as any).accounts[0]).toMatchObject({ code: "6900", change: "1000.00" });
  });
});
