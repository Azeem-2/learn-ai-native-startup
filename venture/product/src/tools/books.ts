// "Ask the books": the model picks a typed question, and code computes the answer with its sources.
// The model never adds up a number itself.
import { z } from "zod";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { fromUnits, negate, toUnits } from "../core/money.ts";
import type { Core } from "../core/app.ts";
import type { Tenant } from "../core/tenant.ts";
import { DateOnly } from "../dsor/operations.ts";
import { bankCodes, type Account, type Entry } from "../dsor/port.ts";

export const BooksQuestion = z.object({
  measure: z.enum(["spending", "income", "profit", "cash_change"]).describe("spending: money on expense accounts. income: money on income accounts. profit: income minus spending. cash_change: the change in bank accounts."),
  from: DateOnly.describe("First day, yyyy-mm-dd."), to: DateOnly.describe("Last day, yyyy-mm-dd."),
  account: z.string().max(20).optional().describe("Only this account code. Get codes from list_accounts."),
  counterparty: z.string().max(200).optional().describe("Only this supplier or customer, spelled as in the books."),
  group_by: z.enum(["none", "account", "counterparty", "month"]).default("none"),
}).refine((q) => q.from <= q.to, "from must not be after to").refine((q) => Date.parse(q.to) - Date.parse(q.from) <= 3 * 366 * 86_400_000, "ask about three years at most");
export type BooksQuestion = z.infer<typeof BooksQuestion>;

export const BooksAnswer = z.object({
  measure: z.string(), from: z.string(), to: z.string(), as_of: z.string(), source: z.string(),
  totals: z.array(z.object({ currency: z.string(), amount: z.string() })),
  groups: z.array(z.object({ key: z.string(), label: z.string(), currency: z.string(), amount: z.string(), entries: z.number() })),
  sources: z.array(z.object({ entry_id: z.string(), date: z.string(), memo: z.string() })).describe("Entries the answer comes from, at most 20."),
  source_count: z.number(), hidden: z.array(z.string()).describe("What was left out, and why."),
});
export type BooksAnswer = z.infer<typeof BooksAnswer>;

const KINDS = { spending: ["expense"], income: ["income"], profit: ["income", "expense"], cash_change: ["asset"] } as const;

export function answerFrom(q: BooksQuestion, accounts: Account[], entries: Entry[], canSeeOwnerOnly: boolean): Omit<BooksAnswer, "as_of" | "source"> {
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  if (q.account && !byCode.has(q.account)) throw new AppError("INVALID_INPUT", `There is no account ${q.account}. Call list_accounts first.`);
  if (q.account && byCode.get(q.account)!.ownerOnly && !canSeeOwnerOnly) throw new AppError("FORBIDDEN", "Only the owner can see this account.");
  const wanted = new Set<string>(KINDS[q.measure]), banks = new Set(bankCodes(accounts)); // the accounts with a statement of their own, never money customers still owe
  const groups = new Map<string, { label: string; currency: string; units: bigint; entries: Set<string> }>();
  const totals = new Map<string, bigint>(), used = new Map<string, Entry>();
  let hid = false;
  const secret = new Set(canSeeOwnerOnly ? [] : accounts.filter((a) => a.ownerOnly).map((a) => a.code));
  for (const e of entries) {
    if (e.lines.some((l) => secret.has(l.account))) { hid = true; continue; } // the whole entry: its bank side shows who was paid, and how much
    if (q.counterparty && (e.counterparty ?? "").toLowerCase() !== q.counterparty.toLowerCase()) continue;
    for (const l of e.lines) {
      const a = byCode.get(l.account);
      if (!a || !wanted.has(a.kind) || (q.measure === "cash_change" && banks.size > 0 && !banks.has(a.code)) || (q.account && l.account !== q.account)) continue;
      // Income and profit read as positive when money comes in. In the books they are credits, so negative.
      const units = toUnits(q.measure === "income" || q.measure === "profit" ? negate(l.amount) : l.amount);
      const [key, label] = q.group_by === "account" ? [l.account, a.name] : q.group_by === "counterparty" ? [e.counterparty ?? "", e.counterparty ?? "No name"] : q.group_by === "month" ? [e.date.slice(0, 7), e.date.slice(0, 7)] : ["all", "All"];
      const id = `${key}|${l.currency}`, g = groups.get(id) ?? { label, currency: l.currency, units: 0n, entries: new Set<string>() };
      g.units += units; g.entries.add(e.id); groups.set(id, g);
      totals.set(l.currency, (totals.get(l.currency) ?? 0n) + units);
      used.set(e.id, e);
    }
  }
  return {
    measure: q.measure, from: q.from, to: q.to,
    totals: [...totals].map(([currency, u]) => ({ currency, amount: fromUnits(u) })), // currencies are never added together
    groups: q.group_by === "none" ? [] : [...groups].sort(([a, x], [b, y]) => q.group_by === "month" ? a.localeCompare(b) : y.units > x.units ? 1 : y.units < x.units ? -1 : a.localeCompare(b))
      .map(([id, g]) => ({ key: id.split("|")[0]!, label: g.label, currency: g.currency, amount: fromUnits(g.units), entries: g.entries.size })),
    sources: [...used.values()].slice(0, 20).map((e) => ({ entry_id: e.id, date: e.date, memo: e.memo })), source_count: used.size,
    hidden: hid ? ["This company has entries only the owner can see, and they are never in this answer."] : [],
  };
}
export async function askBooks(core: Core, t: Tenant, q: BooksQuestion): Promise<BooksAnswer> {
  const { data, observed_at, source } = await core.door.read(t, "balances", async (port, me) => answerFrom(q, await port.listAccounts(me), await port.listEntries(me, { from: q.from, to: q.to }), may(me, "owner_only_accounts")));
  return { ...data, as_of: observed_at, source };
}
/** What is said when there is nothing in the books for a question: never zero, and never a guess. */
export function booksText(a: BooksAnswer): string {
  if (!a.source_count) return `The books have no ${a.measure.replace("_", " ")} entries from ${a.from} to ${a.to}, so I can't give a figure. ${a.hidden.join(" ")}`.trim();
  const total = a.totals.map((x) => `${x.amount} ${x.currency}`).join(" and ");
  return [`${a.measure.replace("_", " ")} from ${a.from} to ${a.to}: ${total}, from ${a.source_count} ${a.source_count === 1 ? "entry" : "entries"}, as of ${a.as_of}.`,
    ...a.groups.map((g) => `- ${g.label}: ${g.amount} ${g.currency}`), ...a.hidden].join("\n");
}
