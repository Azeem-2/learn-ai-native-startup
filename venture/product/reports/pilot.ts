// What the pilot showed, in your terminal. It only counts what is in two tables that people fill in, and an empty
// table gives "not measured", never a result. The files stay outside this repository (docs/pilot/README.md).
//   node reports/pilot.ts <the pilot folder> dev|blind
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import acceptance from "../../docs/LedgerDesk-Rules-v1.1/15-pilot-acceptance.json" with { type: "json" };
import price from "./pilot-price.json" with { type: "json" };
import { add, fromUnits, isDecimal, magnitude, toUnits } from "../src/core/money.ts";
import { rowsOf } from "../src/platform/bank-file.ts";

const Yes = z.enum(["yes", "no"]).transform((v) => v === "yes"), Maybe = z.union([z.literal("").transform(() => null), Yes]);
const Count = z.union([z.literal("").transform(() => null), z.string().regex(/^\d{1,9}$/).transform(Number)]), Money = z.union([z.literal("").transform(() => null), z.string().refine(isDecimal)]);
const Shop = z.string().regex(/^[A-Z]$/, "use one letter, never a name"), MonthName = z.string().regex(/^\d{4}-\d{2}$/), Code = z.string().regex(/^\d{4}$/);
/** One bank line. right_account, needs_person and high_risk come from the accountant; the rest is what Ledger Desk did. */
const LineRow = z.object({ shop: Shop, month: MonthName, id: z.string().min(1), right_account: Code, needs_person: Yes, high_risk: Yes,
  its_account: z.union([z.literal("").transform(() => null), Code]), asked: Yes, posted_alone: Yes, evidence: Yes });
const MonthRow = z.object({ shop: Shop, month: MonthName, closed: Yes, duplicates: Count, unbalanced: Count, unexplained: Money, material_open: Count, wrong_approvals: Count, leaks: Count,
  minutes_before: Count, minutes_now: Count, founder_minutes: Count, answer_hours: Money, partner_fee: Money, other_costs: Money, keeps_paying: Maybe });
export type Line = z.infer<typeof LineRow>;
export type Month = z.infer<typeof MonthRow> & { blind: boolean };

function table<T extends z.ZodObject>(file: string, row: T): z.infer<T>[] {
  const [head = [], ...rows] = rowsOf(readFileSync(file, "utf8")), name = file.split(/[\\/]/).at(-1), want = Object.keys(row.shape), gone = want.filter((c) => !head.includes(c));
  if (gone.length) throw new Error(`${name} has no column ${gone.join(", ")}.`);
  return rows.map((r, i) => {
    const got = row.safeParse(Object.fromEntries(want.map((c) => [c, r[head.indexOf(c)] ?? ""])));
    if (!got.success) throw new Error(`${name}, line ${i + 2}: ${got.error.issues.map((e) => `${e.path.join(".")} (${e.message})`).join("; ")}`);
    return got.data;
  });
}
export function readPilot(folder: string, blind: boolean): { lines: Line[]; months: Month[] } {
  const once = <T>(name: string, rows: T[], key: (r: T) => string) => { const seen = new Set<string>(); rows.forEach((r, i) => { if (seen.has(key(r))) throw new Error(`${name}, line ${i + 2}: this one is in the table twice.`); seen.add(key(r)); }); return rows; };
  return { lines: once("lines.csv", table(join(folder, "lines.csv"), LineRow), (l) => `${l.shop} ${l.month} ${l.id}`), months: once("months.csv", table(join(folder, "months.csv"), MonthRow), (m) => `${m.shop} ${m.month}`).map((m) => ({ ...m, blind })) };
}

/** A share in percent with two decimals, rounded down, or null when there is nothing to divide by. */
const percent = (part: number, whole: number) => (whole ? fromUnits((BigInt(part) * 10_000n / BigInt(whole)) * 100n) : null);
/** The total, or null when there is no month or one of them isn't known. */
const total = (months: Month[], of: (m: Month) => number | null) => (months.length && months.every((m) => of(m) !== null) ? months.reduce((n, m) => n + of(m)!, 0) : null);
const money = (months: Month[], of: (m: Month) => string | null) => (months.length && months.every((m) => of(m) !== null) ? add(months.map((m) => fromUnits(magnitude(of(m)!)))) : null);

export type Score = ReturnType<typeof score>;
export function score(lines: Line[], months: Month[]) {
  const n = (test: (l: Line) => boolean) => lines.filter(test).length, right = (l: Line) => l.its_account === l.right_account;
  const low = (l: Line) => l.posted_alone && !l.needs_person && !l.high_risk, both = months.filter((m) => m.minutes_before !== null && m.minutes_now !== null);
  const timed = months.filter((m) => m.minutes_now !== null), timedLines = n((l) => timed.some((m) => m.shop === l.shop && m.month === l.month)), now = timed.reduce((s, m) => s + m.minutes_now!, 0);
  const before = both.reduce((s, m) => s + m.minutes_before!, 0), after = both.reduce((s, m) => s + m.minutes_now!, 0), said = new Map(months.filter((m) => m.keeps_paying !== null).map((m) => [m.shop, m.keeps_paying]));
  return {
    lines: lines.length, months: months.length, shops: new Set(months.filter((m) => m.closed).map((m) => m.shop)).size, closed: months.filter((m) => m.closed).length, blind: months.filter((m) => m.closed && m.blind).length,
    right_alone: n((l) => l.posted_alone && right(l)), wrong_alone: n((l) => l.posted_alone && !right(l)), right_to_ask: n((l) => l.needs_person && l.asked), missed: n((l) => l.needs_person && !l.asked), needless: n((l) => !l.needs_person && l.asked),
    coverage: percent(n((l) => !l.asked), lines.length), accuracy: percent(n((l) => l.its_account !== null && right(l)), n((l) => l.its_account !== null)), accuracy_alone: percent(n((l) => low(l) && right(l)), n(low)),
    high_risk: percent(n((l) => l.high_risk && l.asked && (l.its_account === null || right(l))), n((l) => l.high_risk)), recall: percent(n((l) => l.needs_person && l.asked), n((l) => l.needs_person)), evidence: percent(n((l) => l.evidence), lines.length),
    duplicates: total(months, (m) => m.duplicates), unbalanced: total(months, (m) => m.unbalanced), unexplained: money(months, (m) => m.unexplained), material_open: total(months, (m) => m.material_open), wrong_approvals: total(months, (m) => m.wrong_approvals), leaks: total(months, (m) => m.leaks),
    time_saved: before > 0 ? (after > before ? `-${percent(after - before, before)}` : percent(before - after, before)) : null,
    /** Rounded up, so a time just over the limit is never shown as under it. */
    minutes_per_100: timedLines ? fromUnits(((BigInt(now) * 1_000_000n + BigInt(timedLines) * 100n - 1n) / (BigInt(timedLines) * 100n)) * 100n) : null,
    founder_minutes: total(months, (m) => m.founder_minutes), answer_hours: months.map((m) => m.answer_hours).filter((h) => h !== null), partner_fees: money(months, (m) => m.partner_fee), other_costs: money(months, (m) => m.other_costs),
    keeps_paying: said.size ? [...said.values()].filter(Boolean).length : null,
  };
}

type Target = { metric: string; target: string; min?: string; max?: string; under?: string };
export const TARGETS = acceptance.targets as Target[];
const VALUE: Record<string, (s: Score) => string | number | null> = {
  "Participating businesses": (s) => (s.months ? s.shops : null), "Bank lines": (s) => s.lines || null, "Overall classification accuracy": (s) => s.accuracy, "Accuracy on low-risk lines posted alone": (s) => s.accuracy_alone, "High-risk treatment": (s) => s.high_risk,
  "Finding what needs a person": (s) => s.recall, "Duplicate entries": (s) => s.duplicates, "Entries that don't balance": (s) => s.unbalanced, "Unexplained bank difference": (s) => s.unexplained, "Material open items at close": (s) => s.material_open,
  "Evidence that can be traced": (s) => s.evidence, "Approvals by someone without the right": (s) => s.wrong_approvals, "Data seen by another company": (s) => s.leaks, "Less review time for the accountant": (s) => s.time_saved, "Hoped-for review time saving": (s) => s.time_saved,
  "Review time for 100 lines": (s) => s.minutes_per_100, "Customers who want to keep paying": (s) => s.keeps_paying, "Months closed": (s) => (s.months ? s.closed : null), "Months tested blind": (s) => (s.months ? s.blind : null),
};
export function judge(s: Score): { metric: string; target: string; state: "not measured" | "reached" | "missed" | "no limit set"; said: string }[] {
  return TARGETS.map((t) => {
    const value = VALUE[t.metric]!(s);
    if (value === null) return { metric: t.metric, target: t.target, state: "not measured", said: "Not measured" };
    const v = toUnits(String(value)), kept = (t.min === undefined || v >= toUnits(t.min)) && (t.max === undefined || v <= toUnits(t.max)) && (t.under === undefined || v < toUnits(t.under));
    return { metric: t.metric, target: t.target, state: t.min ?? t.max ?? t.under ? (kept ? "reached" : "missed") : "no limit set", said: t.metric === "Overall classification accuracy" ? `${value}%, and it answered by itself on ${s.coverage}% of the lines` : String(value) };
  });
}

type Price = { [K in keyof typeof price]: K extends "price_for_each_extra_block" ? string | null : (typeof price)[K] };
/** One month's money for a number of bank lines. What an extra block costs the customer isn't decided, so then there is no price. */
export function monthMoney(lines: number, p: Price) {
  const blocks = Math.max(0, Math.ceil((lines - p.lines_included) / p.lines_in_a_block)), plus = (base: string, each: string) => add([base, ...Array<string>(blocks).fill(each)]);
  const partner = plus(p.partner_fee, p.partner_fee_for_each_extra_block), customer = !blocks ? p.price : p.price_for_each_extra_block === null ? null : plus(p.price, p.price_for_each_extra_block);
  return { customer, partner, left: customer === null ? null : fromUnits(toUnits(customer) - toUnits(partner)) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { opened } = await import("../scripts/pilot-intake.ts");
  const [, , folder, set] = process.argv;
  if (!folder || (set !== "dev" && set !== "blind")) throw new Error("Use: node reports/pilot.ts <the pilot folder> dev|blind");
  const { lines, months } = readPilot(opened(folder, set), set === "blind"), s = score(lines, months);
  console.log(`${set === "blind" ? "The blind month" : "The practice month. These lines were used while building, so this isn't a result."}\n`);
  for (const t of judge(s)) console.log(`${t.state.padEnd(13)} ${t.metric}: ${t.said} (target ${t.target})`);
  console.log(`\nLines: ${s.lines}. By itself, right: ${s.right_alone}, wrong: ${s.wrong_alone}. Asked when it should: ${s.right_to_ask}. Should have asked and didn't: ${s.missed}. Asked when it didn't need to: ${s.needless}.`);
  console.log(`Your minutes: ${s.founder_minutes ?? "not known"}. Hours customers took to answer, by month: ${s.answer_hours.join(", ") || "not known"}. Accountant's fees: ${s.partner_fees ?? "not known"}. Other costs: ${s.other_costs ?? "not known"}.`);
  for (const m of months) { const n = lines.filter((l) => l.shop === m.shop && l.month === m.month).length, c = monthMoney(n, price); console.log(`Shop ${m.shop}, ${m.month}: ${n} lines. At the proposed price: ${c.customer ?? "no price is decided for this many lines"}, accountant ${c.partner}, left before other costs ${c.left ?? "not known"}.`); }
}
