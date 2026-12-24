// The accountant's sums. Pure functions on exact decimals: no database, no model and no float. Where the accountant
// hasn't decided a formula, the answer says so and gives no figure.
import { add, fromUnits, magnitude, negate, toUnits } from "../core/money.ts";
import type { Entry } from "../dsor/port.ts";
import { limit, limitUnits } from "./policy.ts";

const ONE = 10_000n, PAISA = 100n; // units in one rupee, and in one paisa
/** a ÷ b, rounded half away from zero. */
function divide(a: bigint, b: bigint): bigint {
  const minus = a < 0n !== b < 0n, x = a < 0n ? -a : a, y = b < 0n ? -b : b, r = (2n * x + y) / (2n * y);
  return minus ? -r : r;
}
const toPaisa = (units: bigint) => divide(units, PAISA) * PAISA;
const abs = (u: bigint) => (u < 0n ? -u : u), least = (...u: bigint[]) => u.reduce((a, b) => (a < b ? a : b));
const percentOf = (amount: bigint, percent: string) => toPaisa(divide(amount * toUnits(percent), 100n * ONE));
const compare = (expected: string, actual: string) => { const difference = add([actual, negate(expected)]); return { expected, difference, ok: toUnits(difference) === 0n }; };

export function till(x: { opening: string; received: string; paid: string; banked: string; counted: string; cash_sales: string }) {
  const c = compare(add([x.opening, x.received, negate(x.paid), negate(x.banked)]), x.counted);
  const allowed = least(limitUnits("till_variance_max"), percentOf(toUnits(x.cash_sales), limit("till_variance_percent")));
  return { expected: c.expected, difference: c.difference, allowed: fromUnits(allowed), ok: magnitude(c.difference) <= allowed };
}
export const settlement = (x: { gross: string; fees: string; refunds: string; chargebacks: string; taxes: string; received: string }) =>
  compare(add([x.gross, ...[x.fees, x.refunds, x.chargebacks, x.taxes].map(negate)]), x.received);
export const payroll = (x: { gross: string; deductions: string; paid: string }) => compare(add([x.gross, negate(x.deductions)]), x.paid);
/** Opening + purchases + direct costs - closing. The margin warning is a note: whether 3 means points or a relative change isn't decided (P3). */
export function cogs(x: { opening: string; purchases: string; direct: string; closing: string; revenue: string; last_margin?: string | undefined }) {
  const cost = add([x.opening, x.purchases, x.direct, negate(x.closing)]);
  if (toUnits(cost) < 0n) throw new Error("The closing stock is worth more than everything there was to sell. Check the count.");
  const revenue = toUnits(x.revenue), margin = revenue > 0n ? divide((revenue - toUnits(cost)) * 100n * ONE, revenue) : null;
  const last = x.last_margin === undefined ? null : toUnits(x.last_margin), points = margin === null || last === null ? null : toPaisa(margin) - last;
  return { cogs: cost, margin_percent: margin === null ? null : fromUnits(toPaisa(margin)), points: points === null ? null : fromUnits(points),
    relative_percent: points === null || !last ? null : fromUnits(toPaisa(divide(points * 100n * ONE, last))), look: points !== null && abs(points) > limitUnits("margin_anomaly_points") };
}

/** The books, less what the bank hasn't shown yet, plus what the books don't have yet, is what the bank should say. */
export function reconcile(x: { books: string; bank: string; not_on_statement: string[]; not_in_books: string[] }) {
  const explained = add([x.books, ...x.not_on_statement.map(negate), ...x.not_in_books]), difference = add([x.bank, negate(explained)]);
  return { explained, difference: fromUnits(abs(toUnits(difference))), ok: magnitude(difference) <= limitUnits("bank_difference") };
}

/** Equal parts to the paisa. The last one takes what is left, so they always add up. */
export function spread(amount: string, months: number): string[] {
  if (!Number.isInteger(months) || months < 1 || months > 600) throw new Error("Give a whole number of months.");
  const total = toUnits(amount) / PAISA, part = total / BigInt(months);
  return Array.from({ length: months }, (_, i) => fromUnits((i < months - 1 ? part : total - part * BigInt(months - 1)) * PAISA));
}
export interface Asset { cost: string; residual: string; life_months: number; in_use: string; method: "straight_line" | "reducing_balance"; yearly_percent?: string }
const monthNumber = (period: string) => Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7));
/** One month's depreciation in the books. Tax depreciation is another schedule, and its rates aren't verified, so there is none here. */
export function depreciation(a: Asset, period: string) {
  if (a.method === "reducing_balance" && !a.yearly_percent) throw new Error("Reducing balance needs the yearly rate the accountant approved.");
  const n = Math.min(monthNumber(period) - monthNumber(a.in_use) + 1, a.life_months + 1), room = add([a.cost, negate(a.residual)]); // the month it is ready to use counts
  let month = 0n, soFar = 0n;
  if (n >= 1) {
    const straight = a.method === "straight_line" ? spread(room, a.life_months).map(toUnits) : null;
    for (let i = 0; i < n; i++) {
      month = straight ? (straight[i] ?? 0n) : i < a.life_months ? least(toPaisa(divide((toUnits(a.cost) - soFar) * toUnits(a.yearly_percent!), 1200n * ONE)), toUnits(room) - soFar) : 0n;
      soFar += month;
    }
  }
  return { month: fromUnits(month), so_far: fromUnits(soFar), carrying: fromUnits(toUnits(a.cost) - soFar) };
}
export function rupees(amount: string, rate: string): string {
  if (!/^\d{1,8}(\.\d{1,4})?$/.test(rate) || toUnits(rate) <= 0n) throw new Error("Give the exchange rate, and where it came from.");
  return fromUnits(toPaisa(divide(toUnits(amount) * toUnits(rate), ONE)));
}

const BUCKETS = [["0-30", 30], ["31-60", 60], ["61-90", 90], ["over 90", Infinity]] as const;
export interface Aged { name: string; open: string; "0-30": string; "31-60": string; "61-90": string; "over 90": string }
/** What each customer owes us, or we owe each supplier, by age. Money settles the oldest first. Names must be the same: alike isn't enough. */
export function ages(entries: Entry[], account: string, on: string): Aged[] {
  const owed = account.startsWith("2") ? -1n : 1n, people = new Map<string, { name: string; items: { date: string; left: bigint }[] }>();
  for (const e of [...entries].filter((x) => x.date <= on).sort((a, b) => a.date.localeCompare(b.date))) for (const l of e.lines) if (l.account === account) {
    const name = e.counterparty?.trim() || "No name", p = people.get(name.toLowerCase()) ?? { name, items: [] };
    people.set(name.toLowerCase(), p);
    let left = toUnits(l.amount) * owed;
    for (const i of p.items) if (left !== 0n && i.left !== 0n && i.left < 0n !== left < 0n) { const used = least(abs(i.left), abs(left)); i.left += i.left < 0n ? used : -used; left += left < 0n ? used : -used; }
    if (left !== 0n) p.items.push({ date: e.date, left });
  }
  return [...people.values()].flatMap((p) => {
    const sums = BUCKETS.map(() => 0n);
    for (const i of p.items) { const days = (Date.parse(on) - Date.parse(i.date)) / 86_400_000; sums[BUCKETS.findIndex(([, most]) => days <= most)]! += i.left; }
    if (p.items.every((i) => i.left === 0n)) return [];
    return [{ name: p.name, open: fromUnits(sums.reduce((a, b) => a + b, 0n)), ...Object.fromEntries(BUCKETS.map(([k], i) => [k, fromUnits(sums[i]!)])) } as unknown as Aged];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** The most all minor exceptions may add up to in a month with these operating costs. */
export const minorLimit = (costs: string) => fromUnits(least(limitUnits("minor_total_up_to"), percentOf(toUnits(costs), limit("minor_total_percent"))));
/** What counts as material, by the accountant's proposal. With no profit the formula isn't decided, so there is no amount. */
export function material(x: { revenue: string; profit: string }): { amount: string | null; pending: string | null } {
  if (toUnits(x.profit) <= 0n) return { amount: null, pending: "P1" };
  return { amount: fromUnits(least(limitUnits("materiality_max"), percentOf(toUnits(x.revenue), limit("materiality_revenue_percent")), percentOf(toUnits(x.profit), limit("materiality_profit_percent")))), pending: null };
}
/** The entries to look at one by one. The seed makes the choice the same each time, and the caller can't steer it. */
export function sample(ids: string[], riskier: boolean, seed: string): string[] {
  const percent = riskier ? 50 : Number(limit("sampling_min_percent")); // 40 to 50 is still open (P10), so the stricter end
  const count = Math.max(Math.ceil((ids.length * percent) / 100), Number(limit("sampling_min_count")));
  const mark = (s: string) => { let h = 0xcbf29ce484222325n; for (const b of new TextEncoder().encode(s)) h = ((h ^ BigInt(b)) * 0x100000001b3n) & 0xffffffffffffffffn; return h; };
  return ids.map((id) => [mark(`${seed}|${id}`), id] as const).sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x.localeCompare(y))).slice(0, count).map(([, id]) => id);
}

const EXEMPT = new Set(["6030", "5020", "6050", "6075"]); // utilities, freight and travel, as the accountant reported them. Not verified (P6)
/** Cash payments that income tax may not allow. A warning in words: it works out no tax, and changes nothing in the books. */
export function cashWarnings(entries: Entry[], cash: string[], costs: Record<string, string>): string[] {
  const out: string[] = [], totals = new Map<string, bigint>();
  for (const e of entries) {
    if (!e.lines.some((l) => cash.includes(l.account) && toUnits(l.amount) < 0n)) continue;
    for (const l of e.lines) {
      const paid = toUnits(l.amount);
      if (!costs[l.account] || EXEMPT.has(l.account) || paid <= 0n) continue;
      totals.set(l.account, (totals.get(l.account) ?? 0n) + paid);
      if (paid > limitUnits("cash_tax_single")) out.push(`${e.date}: cash on ${costs[l.account]}, ${l.amount} in one payment. Tax may not allow it. The accountant decides.`);
    }
  }
  for (const [account, sum] of totals) if (sum > limitUnits("cash_tax_head_total")) out.push(`Cash on ${costs[account]}: ${fromUnits(sum)} together. Tax may not allow it. The accountant decides.`);
  return out;
}
