// Eighty accounting cases, each with a right treatment and a wrong one, through the real door on made-up books.
// They prove that the product stops and says why. Whether the accounting is right is for the accountant to say.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as sums from "../../src/accounting/sums.ts";
import type { Entry } from "../../src/dsor/port.ts";
import { agree, booked, closeByHand, makePkShop, put, says, testCore, type Case, type Core, type PkShop } from "../support/pack.ts";

interface Step extends Case { says?: string[]; refused?: string; bank?: string; match?: number; amount?: string }
interface Row { id: string; title: string; rules: string[]; entity: never; business: never; closed?: string; before?: Case[]; right: Step[]; wrong: Step[]; after?: Record<string, string>; aged?: { account: string; on: string; open: Record<string, string> }; sums?: { sum: keyof typeof sums; given: any; expect: any }[]; also_tested_in?: string }
const load = (name: string) => JSON.parse(readFileSync(new URL(`../../../docs/LedgerDesk-Rules-v1.1/${name}`, import.meta.url), "utf8")).cases as Row[];
const all = [...load("12-professional-cases.json"), ...load("13-development-cases.json")];
const ever = { from: "2000-01-01", to: "2099-12-31" };
const tag = (c: Row) => `${c.rules.join(" ")} ${c.id}`;

async function start(c: Row) {
  const shop = await makePkShop({ entity: c.entity, business: c.business }), { core } = testCore(), entries: string[] = [];
  for (const b of c.before ?? []) entries.push(await booked(core, shop, b));
  if (c.closed) await closeByHand(shop, c.closed);
  return { shop, core, entries };
}
async function step(core: Core, shop: PkShop, s: Step, entries: string[]) {
  if (!s.bank) return put(core, shop, s);
  const amount = s.amount ?? s.lines.find(([a]) => a === "1030")![1], owner = await shop.as("owner"), sourceId = crypto.randomUUID();
  await core.door.command(owner, "import_bank_lines", { lines: [{ sourceId, date: s.date, description: s.bank, amount, currency: "PKR", account: "1030" }] }, `import-${sourceId}`);
  const line = (await core.door.read(owner, "list_bank_lines", (p, t) => p.listBankLines(t, ever))).data.find((l) => l.sourceId === sourceId)!;
  return s.match !== undefined ? core.door.command(owner, "match_bank_line", { bankLineId: line.id, entryId: entries[s.match]! }, `match-${sourceId}`) : put(core, shop, s, { bankLineId: line.id });
}

it("there are twenty cases from the accountant's practice and sixty more", () => {
  expect([load("12-professional-cases.json").length, load("13-development-cases.json").length, new Set(all.map((c) => c.id)).size]).toEqual([20, 60, 80]);
});
describe("the right treatment", () => {
  it.each(all.map((c) => [tag(c), c.title, c] as const))("%s right: %s", async (_tag, _title, c) => {
    const { shop, core, entries } = await start(c), seen: string[] = [];
    for (const s of c.right) {
      const r = await step(core, shop, s, entries);
      expect(r.status, says(r)).toBe("needs_approval"); // no rule is approved, so nothing is booked with no person
      for (const why of s.says ?? []) expect(says(r)).toContain(why);
      seen.push(says(r));
      const done = await agree(core, shop, r);
      expect(done.status, says(done)).toBe("committed");
    }
    const t = await shop.as("reviewer"), books = (await core.door.read(t, "balances", async (p, me) => ({ sums: await p.balances(me, ever), entries: await p.listEntries(me, ever) }))).data;
    for (const [account, amount] of Object.entries(c.after ?? {})) expect([account, books.sums.find((b) => b.account === account && b.currency === "PKR")?.amount ?? "0.00"]).toEqual([account, amount]);
    if (c.aged) expect(Object.fromEntries(sums.ages(books.entries, c.aged.account, c.aged.on).map((a) => [a.name, a.open]))).toEqual(c.aged.open);
    for (const x of c.sums ?? []) work(x, books.entries);
  });
});
describe("the wrong treatment", () => {
  it.each(all.map((c) => [tag(c), c.title, c] as const))("%s stopped: %s", async (_tag, _title, c) => {
    const { shop, core, entries } = await start(c);
    for (const [i, s] of c.wrong.entries()) {
      const r = await step(core, shop, s, entries);
      if (s.refused) { expect(r.status).toBe("denied"); expect(says(r)).toContain(s.refused); continue; }
      expect(r.status, says(r)).toBe("needs_approval");
      for (const why of s.says ?? []) expect(says(r)).toContain(why);
      if (i < c.wrong.length - 1) await agree(core, shop, r);
    }
    const last = c.wrong.at(-1)!;
    expect(last.refused ?? last.says?.length, "a wrong treatment must say what is wrong").toBeTruthy();
  });
});
function work(x: NonNullable<Row["sums"]>[number], entries: Entry[]) {
  if (x.sum === "cashWarnings") { const w = sums.cashWarnings(entries, ["1010", "1020", "1025"], { "5015": "Merchandise Purchases" }).join("\n"); for (const say of x.expect as string[]) expect(w).toContain(say); return; }
  const given = x.sum === "spread" ? [x.given.amount, x.given.months] : x.sum === "rupees" ? [x.given.amount, x.given.rate] : [x.given];
  const got = (sums[x.sum] as (...a: unknown[]) => unknown)(...given);
  if (got && typeof got === "object" && !Array.isArray(got)) expect(got).toMatchObject(x.expect); else expect(got).toEqual(x.expect);
}
