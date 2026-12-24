// A typed tool (step 44): "why is this month different from that one?" answered by code, with no model.
// The spec is docs/typed-tools/compare-months.md. It uses the same figures as ask_books, so the two always agree.
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { fromUnits, magnitude, negate, toUnits } from "../core/money.ts";
import { may } from "../core/roles.ts";
import type { Tenant } from "../core/tenant.ts";
import { Period } from "../dsor/operations.ts";
import { periodRange, type Account, type Entry } from "../dsor/port.ts";
import { answerFrom, type BooksQuestion } from "./books.ts";

export const CompareInput = z.object({
  measure: z.enum(["spending", "income", "profit"]).default("spending"),
  period: Period.describe("The month to explain, yyyy-mm."), compared_with: Period.describe("The month to compare it with, yyyy-mm."),
}).refine((i) => i.period !== i.compared_with, "Choose two different months.");
export type CompareInput = z.infer<typeof CompareInput>;
const Change = z.object({ label: z.string(), before: z.string(), after: z.string(), change: z.string(), percent: z.number().nullable().describe("Empty when there was nothing before.") });
export const Comparison = z.object({
  measure: z.string(), period: z.string(), compared_with: z.string(), as_of: z.string(), source: z.string(),
  totals: z.array(Change.omit({ label: true }).extend({ currency: z.string() })),
  accounts: z.array(Change.extend({ code: z.string(), currency: z.string(), because: z.array(z.object({ name: z.string(), change: z.string() })).describe("The three names that changed most in this account.") })),
  entries: z.object({ before: z.number(), after: z.number() }), hidden: z.array(z.string()),
});
export type Comparison = z.infer<typeof Comparison>;

const percent = (before: bigint, after: bigint) => (before === 0n ? null : Number(((after - before) * 1000n) / (before < 0n ? -before : before)) / 10);
const row = (before: bigint, after: bigint) => ({ before: fromUnits(before), after: fromUnits(after), change: fromUnits(after - before), percent: percent(before, after) });
const size = (amount: string) => magnitude(amount);

export function compare(i: CompareInput, accounts: Account[], before: Entry[], after: Entry[], canSeeOwnerOnly: boolean): Omit<Comparison, "as_of" | "source"> {
  const ask = (period: string, entries: Entry[], extra: Pick<BooksQuestion, "group_by"> & { account?: string }) => answerFrom({ measure: i.measure, ...periodRange(period), ...extra }, accounts, entries, canSeeOwnerOnly);
  /** Both months side by side. Currencies stay apart. */
  const pair = (extra: Pick<BooksQuestion, "group_by"> & { account?: string }) => {
    const a = ask(i.compared_with, before, extra), b = ask(i.period, after, extra), rows = new Map<string, { key: string; label: string; currency: string; before: bigint; after: bigint }>();
    for (const [side, from] of [["before", a], ["after", b]] as const) for (const g of from.groups) {
      const id = `${g.key}|${g.currency}`, r = rows.get(id) ?? { key: g.key, label: g.label, currency: g.currency, before: 0n, after: 0n };
      r[side] = toUnits(g.amount); rows.set(id, r);
    }
    return { a, b, rows: [...rows.values()].filter((r) => r.before !== r.after) };
  };
  const all = pair({ group_by: "account" }), sum = (x: typeof all.a, currency: string) => toUnits(x.totals.find((t) => t.currency === currency)?.amount ?? "0");
  return {
    measure: i.measure, period: i.period, compared_with: i.compared_with,
    totals: [...new Set([...all.a.totals, ...all.b.totals].map((t) => t.currency))].sort().map((currency) => ({ currency, ...row(sum(all.a, currency), sum(all.b, currency)) })),
    accounts: all.rows.map((r) => ({
      code: r.key, label: r.label, currency: r.currency, ...row(r.before, r.after),
      because: pair({ group_by: "counterparty", account: r.key }).rows.filter((x) => x.currency === r.currency).map((x) => ({ name: x.label, change: fromUnits(x.after - x.before) })).sort((x, y) => (size(y.change) > size(x.change) ? 1 : size(y.change) < size(x.change) ? -1 : x.name.localeCompare(y.name))).slice(0, 3),
    })).sort((x, y) => (size(y.change) > size(x.change) ? 1 : size(y.change) < size(x.change) ? -1 : x.code.localeCompare(y.code))),
    entries: { before: all.a.source_count, after: all.b.source_count }, hidden: [...new Set([...all.a.hidden, ...all.b.hidden])],
  };
}
export async function compareMonths(core: Core, t: Tenant, i: CompareInput): Promise<Comparison> {
  const { data, observed_at, source } = await core.door.read(t, "balances", async (port, me) => compare(i, await port.listAccounts(me), await port.listEntries(me, periodRange(i.compared_with)), await port.listEntries(me, periodRange(i.period)), may(me, "owner_only_accounts")));
  return { ...data, as_of: observed_at, source };
}
export function compareText(c: Comparison): string {
  const empty = [[c.entries.before, c.compared_with], [c.entries.after, c.period]].filter(([n]) => !n).map(([, p]) => p);
  if (empty.length) return `The books have no ${c.measure} entries for ${empty.join(" or ")}, so I can't compare the two months. ${c.hidden.join(" ")}`.trim();
  const says = (x: { change: string; percent: number | null }) => `${toUnits(x.change) < 0n ? "down" : "up"} ${toUnits(x.change) < 0n ? negate(x.change) : x.change}${x.percent === null ? "" : ` (${Math.abs(x.percent)}%)`}`;
  return [...c.totals.map((t) => `${c.measure} in ${c.period}: ${t.after} ${t.currency}, ${toUnits(t.change) === 0n ? "the same as" : `${says(t)} from`} ${t.before} in ${c.compared_with}, as of ${c.as_of}.`),
    ...c.accounts.map((a) => `- ${a.label}: ${says(a)} ${a.currency}. ${a.because.map((b) => `${b.name} ${toUnits(b.change) < 0n ? "" : "+"}${b.change}`).join(", ")}`), ...c.hidden].join("\n");
}
