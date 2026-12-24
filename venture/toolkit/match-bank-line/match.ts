// Matches one bank line to open ledger entries. The rules are in SPEC.md.

export interface BankLine {
  id: string;
  date: string; // yyyy-mm-dd
  amount: string; // exact decimal; money out is negative
  currency: string; // ISO 4217, for example "USD"
  reference: string | null;
}
export type LedgerEntry = BankLine;

export type MatchResult =
  | { status: "matched" | "ambiguous"; entryIds: string[] }
  | { status: "unmatched"; reason: "no_candidate" | "currency_mismatch" };

const WINDOW_DAYS = 3;
const MAX_SPLIT = 4;

// Amounts are compared as whole units of 1/10,000, never as floating-point numbers.
function toUnits(amount: string): bigint {
  const m = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(amount);
  if (!m) throw new Error(`amount is not an exact decimal: "${amount}"`);
  const units = BigInt(m[2]! + (m[3] ?? "").padEnd(4, "0"));
  return m[1] ? -units : units;
}

function toDay(date: string): number {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date)
    throw new Error(`date is not a real day: "${date}"`);
  return ms / 86_400_000;
}

const ref = (value: string | null) => value?.trim().toUpperCase() || null;

// Every group of 2 to MAX_SPLIT entries that adds up exactly to the target.
function splits(entries: { id: string; units: bigint }[], target: bigint): string[][] {
  const found: string[][] = [];
  const walk = (start: number, ids: string[], sum: bigint) => {
    if (ids.length >= 2 && sum === target) found.push(ids);
    if (ids.length === MAX_SPLIT) return;
    for (let i = start; i < entries.length; i++) walk(i + 1, [...ids, entries[i]!.id], sum + entries[i]!.units);
  };
  walk(0, [], 0n);
  return found;
}

export function matchBankLine(line: BankLine, entries: LedgerEntry[]): MatchResult {
  const target = toUnits(line.amount);
  const day = toDay(line.date);
  const lineRef = ref(line.reference);

  const near = entries
    .map((e) => ({ id: e.id, units: toUnits(e.amount), day: toDay(e.date), ref: ref(e.reference), currency: e.currency }))
    .filter((e) => Math.abs(e.day - day) <= WINDOW_DAYS)
    .filter((e) => !lineRef || !e.ref || e.ref === lineRef); // a different reference is a different payment

  const open = near.filter((e) => e.currency === line.currency);
  const sameAmount = open.filter((e) => e.units === target);
  const sameRef = lineRef ? sameAmount.filter((e) => e.ref === lineRef) : [];
  const best = sameRef.length > 0 ? sameRef : sameAmount;
  if (best.length === 1) return { status: "matched", entryIds: [best[0]!.id] };
  if (best.length > 1) return { status: "ambiguous", entryIds: best.map((e) => e.id) };

  if (lineRef) {
    const found = splits(open.filter((e) => e.ref === lineRef), target);
    if (found.length === 1) return { status: "matched", entryIds: found[0]! };
    if (found.length > 1) return { status: "ambiguous", entryIds: [...new Set(found.flat())] };
  }
  const otherCurrency = near.some((e) => e.currency !== line.currency && e.units === target);
  return { status: "unmatched", reason: otherCurrency ? "currency_mismatch" : "no_candidate" };
}
