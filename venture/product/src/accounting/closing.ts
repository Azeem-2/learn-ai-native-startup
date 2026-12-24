// The eighteen checks before a month closes, and the reports that come with it (06-closing-policy.md in the rule package). Code works out what it
// can. The rest needs the accountant's own word, and a word given before the last change to the month doesn't count.
import { z } from "zod";
import type { Query } from "../core/db.ts";
import { AppError } from "../core/errors.ts";
import { add, fromUnits, isDecimal, magnitude, negate, normal, toUnits } from "../core/money.ts";
import type { Tenant } from "../core/tenant.ts";
import { bankCodes, bankOf, periodRange, type Account, type Entry, type LedgerPort } from "../dsor/port.ts";
import { BANK_FEES, CARDS, CASH, isProposed, limit, limitUnits, PAYABLE, RECEIVABLE, reviewKind, SUSPENSE, TRANSFERS } from "./policy.ts";
import { ages, cashWarnings, cogs, material, minorLimit, payroll, reconcile, sample, settlement, till } from "./sums.ts";

export interface Books { t: Tenant; port: LedgerPort; q: <T>(work: (q: Query) => Promise<T>) => Promise<T> }
export type State = "ok" | "confirmed" | "not_applicable" | "needs_person" | "blocked";
export interface Control { n: number; title: string; state: State; detail: string; /** Amounts the accountant must give. */ asks: string[]; /** Code decides it, so nobody can confirm it by hand. */ byCode: boolean }
interface Check { control: number; state: "confirmed" | "not_applicable" | "failed"; note: string; figures: Record<string, string> | null; checked_by: string; at: string; late: boolean }
interface Import { account: string; first_day: string; last_day: string; opening: string | null; closing: string | null }
export interface Exception { id: string; period: string; kind: string; rule: string; severity: "minor" | "material"; amount: string | null; what: string; confidential: boolean; raised_at: string; resolution: string | null; resolved_by: string | null; evidence_ref: string | null }

const day = (d: string, by: number) => new Date(Date.parse(d) + by * 86_400_000).toISOString().slice(0, 10);
const isZero = (a: string) => toUnits(a) === 0n, list = (x: string[], most = 4) => `${x.slice(0, most).join(", ")}${x.length > most ? ` and ${x.length - most} more` : ""}`;
const COLUMNS = "id, period, kind, rule, severity, amount::text, what, confidential, raised_at, resolution, resolved_by, evidence_ref";

/** Everything the checks and the reports read, at one moment. */
export async function gather({ t, port, q }: Books, period: string) {
  const range = periodRange(period), id = t.companyId;
  const [accounts, entries, lines, isClosed] = await Promise.all([port.listAccounts(t), port.listEntries(t, { from: "1900-01-01", to: range.to }), port.listBankLines(t, { from: "1900-01-01", to: day(range.to, 62) }), port.isClosed(t, period)]);
  const own = await q(async (sql) => ({
    company: (await sql("SELECT currency, entity_type, business_type, (SELECT count(*)::int FROM connections WHERE company_id = $1 AND kind = 'bank-feed') AS feed FROM companies WHERE company_id = $1", [id]))[0]!,
    periods: await sql<{ period: string; closed: boolean }>("SELECT period, closed_at IS NOT NULL AS closed FROM periods WHERE company_id = $1", [id]),
    imports: await sql<Import>("SELECT account_code AS account, first_day, last_day, opening::text, closing::text FROM statement_imports WHERE company_id = $1 ORDER BY last_day, imported_at", [id]),
    exceptions: (await sql<Exception>(`SELECT ${COLUMNS} FROM accounting_exceptions WHERE company_id = $1 AND (period = $2 OR (period < $2 AND resolved_at IS NULL)) ORDER BY raised_at, id`, [id, period])).map((x) => ({ ...x, amount: x.amount === null ? null : normal(x.amount) })),
    checks: await sql<Check>(`SELECT DISTINCT ON (control) control, state, note, figures, checked_by, checked_at::text AS at,
        checked_at < coalesce((SELECT max(recorded_at) FROM entries WHERE company_id = $1 AND to_char(entry_date, 'YYYY-MM') <= $2), checked_at) AS late
      FROM closing_checks WHERE company_id = $1 AND period = $2 ORDER BY control, seq DESC`, [id, period]),
    approved: new Set((await sql("SELECT e.id FROM entries e JOIN door_records r ON r.company_id = e.company_id AND r.kind = 'approval' AND r.proposal_id::text = e.idempotency_key WHERE e.company_id = $1 AND to_char(e.entry_date, 'YYYY-MM') = $2", [id, period])).map((r) => r.id as string)),
    touched: (await sql("SELECT count(*)::int AS n FROM entries e JOIN periods p ON p.company_id = e.company_id AND p.period = to_char(e.entry_date, 'YYYY-MM') WHERE e.company_id = $1 AND p.closed_at IS NOT NULL AND e.recorded_at > p.closed_at", [id]))[0]!.n as number,
    approvals: await sql("SELECT r.recorded_at AS at, r.actor, r.body->>'operation' AS operation, r.proposal_id FROM door_records r JOIN proposals p ON p.company_id = r.company_id AND p.id = r.proposal_id WHERE r.company_id = $1 AND r.kind = 'approval' AND coalesce(p.payload->>'period', left(p.payload->>'date', 7)) = $2 ORDER BY r.recorded_at", [id, period]),
    reopened: await sql("SELECT was_closed_at, reason, evidence_ref, reopened_at FROM period_reopenings WHERE company_id = $1 AND period = $2 ORDER BY reopened_at", [id, period]),
    questions: (await sql("SELECT count(*)::int AS n FROM questions WHERE company_id = $1 AND period = $2 AND answer IS NULL", [id, period]))[0]!.n as number,
    started: (await sql("SELECT 1 FROM close_jobs WHERE company_id = $1 AND period = $2", [id, period])).length > 0,
  }));
  return { id, period, range, accounts, entries, month: entries.filter((e) => e.date >= range.from), lines, currency: own.company.currency as string, isClosed, ...own };
}
export type Gathered = Awaited<ReturnType<typeof gather>>;

const sums = (g: Gathered, entries: Entry[]) => { const m = new Map<string, bigint>(); for (const e of entries) for (const l of e.lines) if (l.currency === g.currency) m.set(l.account, (m.get(l.account) ?? 0n) + toUnits(l.amount)); return m; };
const balance = (g: Gathered, code: string, entries = g.entries) => fromUnits(sums(g, entries).get(code) ?? 0n);
const ofKind = (g: Gathered, kind: Account["kind"], keep: (code: string) => boolean = () => true) => new Set(g.accounts.filter((a) => a.kind === kind && keep(a.code)).map((a) => a.code));
const totalOf = (g: Gathered, codes: Set<string>, entries: Entry[]) => fromUnits([...sums(g, entries)].filter(([c]) => codes.has(c)).reduce((n, [, u]) => n + u, 0n));
const running = (g: Gathered) => totalOf(g, ofKind(g, "expense", (c) => c.startsWith("6")), g.month);
const revenueOf = (g: Gathered) => negate(totalOf(g, ofKind(g, "income"), g.month));
const kindOf = (g: Gathered, code: string) => { const a = g.accounts.find((x) => x.code === code); return a ? reviewKind(a) : null; };
const marked = (g: Gathered, kinds: string[]) => g.month.filter((e) => e.lines.some((l) => kinds.includes(kindOf(g, l.account) ?? "")));
const total = (e: Entry) => add(["0", ...e.lines.map((l) => l.amount).filter((a) => toUnits(a) > 0n)]);

/** The bank and wallet accounts in use, each with what the books say, what the bank says and what explains the gap. */
export function bankRows(g: Gathered, given: Record<string, string> | null = null) {
  const codes = bankCodes(g.accounts), first = codes[0], equity = ofKind(g, "equity");
  return codes.filter((c) => c === first || g.entries.some((e) => e.lines.some((l) => l.account === c)) || g.lines.some((l) => l.account === c) || g.imports.some((i) => i.account === c)).map((code) => {
    const mine = g.lines.filter((l) => bankOf(g.accounts, l) === code), files = g.imports.filter((i) => i.account === code), begins = files.map((i) => i.first_day).sort()[0] ?? g.range.from;
    const last = files.filter((i) => i.first_day <= g.range.to && i.closing !== null).at(-1), later = last ? mine.filter((l) => l.date > g.range.to && l.date <= last.last_day).map((l) => l.amount) : [];
    const bank = last ? add([last.closing!, ...later.map(negate)]) : (given?.[`closing_${code}`] ?? null), shown = new Map(mine.flatMap((l) => (l.entryId ? [[l.entryId, l.date] as const] : [])));
    // What the books had before the first statement is in its opening balance, and so is the entry that opened the books.
    const loose = g.entries.filter((e) => e.lines.some((l) => l.account === code) && (shown.get(e.id) ?? "9999") > g.range.to && e.date >= begins && !(e.date === begins && e.lines.some((l) => equity.has(l.account))));
    const waiting = loose.map((e) => ({ entry: e.id, date: e.date, who: e.counterparty ?? e.memo, amount: balance(g, code, [e]) })), missing = mine.filter((l) => !l.entryId && l.date <= g.range.to), books = balance(g, code);
    const sum = bank === null ? null : reconcile({ books, bank, not_on_statement: waiting.map((w) => w.amount), not_in_books: missing.map((l) => l.amount) });
    return { code, name: g.accounts.find((a) => a.code === code)!.name, books, bank, waiting, missing: missing.length, files, explained: sum?.explained ?? null, difference: sum?.difference ?? null, ok: sum?.ok ?? false };
  });
}
/** Days of the month that no statement covers. */
export function gaps(files: Pick<Import, "first_day" | "last_day">[], range: { from: string; to: string }): string[] {
  const out: string[] = [], say = (a: string, b: string) => { if (a <= b) out.push(a === b ? a : `${a} to ${b}`); }, sooner = (a: string, b: string) => (a < b ? a : b);
  let next = range.from;
  for (const f of [...files].sort((a, b) => a.first_day.localeCompare(b.first_day))) {
    if (f.last_day < next || next > range.to) continue;
    say(next, sooner(day(f.first_day, -1), range.to));
    next = day(f.last_day, 1);
  }
  say(next, range.to);
  return out;
}
/** Entries that need a paper and have none. Bank fees and moves between the shop's own accounts are on the statement. */
export const noPaper = (g: Gathered) => g.month.filter((e) => {
  if (e.documentId || e.lines.every((l) => l.account === TRANSFERS || CASH.includes(l.account) || g.accounts.find((a) => a.code === l.account)?.bank)) return false;
  if (e.lines.every((l) => l.account === BANK_FEES || toUnits(l.amount) < 0n)) return false;
  return magnitude(total(e)) > limitUnits("receipt_above") || e.lines.some((l) => kindOf(g, l.account) !== null);
});

const ASKED = "Waiting for the accountant to check it.";
/** `full` is for the accountant. Anyone else is never told that something confidential is open, or that there is such a thing. */
export function controls(g: Gathered, full: boolean): Control[] {
  const out: Control[] = [], checks = new Map(g.checks.map((c) => [c.control, c])), cur = g.currency;
  const put = (n: number, title: string, state: State, detail: string, byCode = true, asks: string[] = []) => void out.push({ n, title, state, detail, asks, byCode });
  const person = (n: number, title: string, detail: string, asks: string[] = [], sum?: (f: Record<string, string>) => string | null) => {
    const c = checks.get(n);
    if (!c) return put(n, title, "needs_person", `${detail} ${ASKED}`.trim(), false, asks);
    if (c.late) return put(n, title, "needs_person", `${detail} The books changed after the accountant checked this, so it needs another look.`.trim(), false, asks);
    if (c.state === "failed") return put(n, title, "blocked", full ? `The accountant says no: ${c.note}` : "The accountant isn't satisfied yet.", false, asks);
    if (c.state === "not_applicable") return put(n, title, "not_applicable", c.note, false, asks);
    const problem = sum?.(c.figures ?? {}) ?? null;
    put(n, title, problem ? "blocked" : "confirmed", problem ?? c.note, false, asks);
  };
  const used = (...codes: string[]) => g.month.some((e) => e.lines.some((l) => codes.includes(l.account)));

  const [y, m] = g.period.split("-").map(Number) as [number, number], prior = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  if (g.periods.some((p) => p.period === prior && p.closed)) put(1, "Opening balances", "ok", `They carry over from ${prior}, which is closed.`);
  else person(1, "Opening balances", `${prior} wasn't closed here, so compare the opening balances with the last approved ones.`);

  const given = checks.get(3)?.late ? null : (checks.get(3)?.figures ?? null), banks = bankRows(g, given), holes = banks.flatMap((b) => gaps(b.files, g.range).map((h) => `${b.name}, ${h}`));
  if (!holes.length) put(2, "Statements cover the month", "ok", "Every day is on a statement.");
  else person(2, "Statements cover the month", `${g.company.feed ? "These days came from the bank feed, with no statement" : "No statement covers"}: ${list(holes)}.`);

  const unknown = banks.filter((b) => b.bank === null), off = banks.filter((b) => b.bank !== null && !b.ok), byHand = given ? Object.keys(given) : [];
  if (off.length) put(3, "Bank accounts reconcile", "blocked", off.map((b) => `${b.name}: ${b.difference} ${cur} that nobody can explain.`).join(" "), byHand.length === 0, byHand);
  else if (unknown.length) person(3, "Bank accounts reconcile", `No closing balance is known for ${list(unknown.map((b) => b.name))}.`, unknown.map((b) => `closing_${b.code}`), () => "Give the closing balance.");
  else { const n = banks.reduce((k, b) => k + b.waiting.length, 0); put(3, "Bank accounts reconcile", "ok", `The books and the bank agree.${n ? ` ${n} of our entries aren't on a statement yet.` : ""}`, byHand.length === 0, byHand); }

  if (used(CARDS, "4020") || !isZero(balance(g, CARDS))) person(4, "Card and wallet sales", `By the books, ${balance(g, CARDS)} ${cur} hasn't reached the bank yet.`, ["gross", "fees", "refunds", "chargebacks", "taxes", "received"], (f) => { const r = settlement(f as never); return r.ok ? null : `The settlement and what the bank received are ${r.difference} ${cur} apart.`; });
  else put(4, "Card and wallet sales", "not_applicable", "No card sales this month.");

  const boxes = CASH.filter((c) => used(c) || !isZero(balance(g, c))), below = boxes.filter((c) => toUnits(balance(g, c)) < 0n);
  if (below.length) put(5, "Cash agrees with the books", "blocked", `By the books, ${list(below)} holds less than nothing.`);
  else if (boxes.length) person(5, "Cash agrees with the books", boxes.map((c) => `${c} should hold ${balance(g, c)} ${cur}.`).join(" "), [...boxes.map((c) => `counted_${c}`), "cash_sales_that_day"], (f) => {
    for (const c of boxes) { const r = till({ opening: balance(g, c), received: "0.00", paid: "0.00", banked: "0.00", counted: f[`counted_${c}`]!, cash_sales: f.cash_sales_that_day! }); if (!r.ok) return `${c} is out by ${r.difference} ${cur}, and ${r.allowed} is allowed.`; }
    return null;
  });
  else put(5, "Cash agrees with the books", "not_applicable", "No cash this month.");

  const all = fromUnits([...sums(g, g.entries).values()].reduce((a, b) => a + b, 0n));
  put(6, "Entries balance", isZero(all) ? "ok" : "blocked", isZero(all) ? `${g.month.length} entries, and debits equal credits.` : `Out by ${all} ${cur}.`);

  const bare = noPaper(g);
  if (bare.length) person(7, "Receipts and papers", `${bare.length} ${bare.length === 1 ? "entry has" : "entries have"} no paper.`); else put(7, "Receipts and papers", "ok", "Every entry that needs a paper has one.");
  person(8, "Personal spending", `Entries on the owners' accounts: ${marked(g, ["owner", "director"]).length}.`);
  const loans = marked(g, ["loan", "owner", "director"]), pay = marked(g, ["payroll"]);
  if (loans.length) person(9, "Loans and the owners' money", `Entries to look at: ${loans.length}.`); else put(9, "Loans and the owners' money", "not_applicable", "None this month.");
  if (pay.length) person(10, "Payroll", "Compare it with the approved payroll register.", ["gross", "deductions", "paid"], (f) => { const r = payroll(f as never); return r.ok ? null : `The register and what was paid are ${r.difference} ${cur} apart.`; }); else put(10, "Payroll", "not_applicable", "None this month.");

  const goods = g.accounts.filter((a) => a.code === "1200" || (a.kind === "expense" && a.code.startsWith("5"))).map((a) => a.code);
  if (used(...goods) || !isZero(balance(g, "1200"))) person(11, "Stock and the cost of what was sold", "Give the stock counts.", ["opening", "purchases", "direct", "closing"], (f) => { try { stockSum(g, f); return null; } catch (e) { return (e as Error).message; } });
  else put(11, "Stock and the cost of what was sold", "not_applicable", "No goods this month.");

  const tax = warnings(g);
  person(12, "Tax", `${tax.length ? `${tax.length} ${tax.length === 1 ? "warning" : "warnings"}.` : "No cash warning."} No tax status was looked up, because there is no automatic lookup.`);
  const unseen = g.month.filter((e) => !g.approved.has(e.id) && (magnitude(total(e)) > limitUnits("individual_review_above") || e.lines.some((l) => kindOf(g, l.account) !== null)));
  put(13, "Entries that need a person had one", unseen.length ? "blocked" : "ok", unseen.length ? `${unseen.length} were booked with no approval on record.` : "Each has an approval by name.");

  const open = g.exceptions.filter((x) => x.resolution === null), seen = open.filter((x) => full || !x.confidential), big = seen.filter((x) => x.severity === "material");
  if (big.length) put(14, "Nothing material is open", "blocked", `${big.length} open: ${list(big.map((x) => x.what.slice(0, 80)))}`);
  else if (open.length > seen.length) put(14, "Nothing material is open", "needs_person", ASKED); // what any check says that the accountant hasn't done
  else put(14, "Nothing material is open", "ok", "Nothing is open.");
  const stuck = SUSPENSE.filter((c) => !isZero(balance(g, c))), way = balance(g, TRANSFERS);
  if (stuck.length) put(15, "Unresolved accounts are empty", "blocked", stuck.map((c) => `${c} still holds ${balance(g, c)} ${cur}.`).join(" "));
  else if (!isZero(way)) person(15, "Unresolved accounts are empty", `${way} ${cur} is on its way between your own accounts (1090).`);
  else put(15, "Unresolved accounts are empty", "ok", "They are at zero.");
  const small = seen.filter((x) => x.severity === "minor"), sum = add(["0", ...small.map((x) => x.amount!)]), most = minorLimit(running(g)), count = limit("minor_exceptions_max");
  const fine = small.length <= Number(count) && small.every((x) => magnitude(x.amount!) <= limitUnits("minor_exception_up_to")) && magnitude(sum) <= toUnits(most);
  put(16, "Minor exceptions are within the limits", fine ? "ok" : "blocked", small.length ? `${small.length} minor, ${sum} ${cur} together. At most ${count}, and ${most} ${cur} together.` : "None.");
  put(17, "Nobody changed a closed month", g.touched ? "blocked" : "ok", g.touched ? `${g.touched} entries came after a month was closed.` : "The database refuses it, and nothing got through.");
  put(18, "The accountant saw the whole package", g.isClosed ? "ok" : "needs_person", g.isClosed ? "Signed off." : "The sign-off is this check.");
  return out;
}
const stockSum = (g: Gathered, f: Record<string, string>) => cogs({ opening: f.opening!, purchases: f.purchases!, direct: f.direct!, closing: f.closing!, revenue: revenueOf(g) });
const warnings = (g: Gathered) => cashWarnings(g.month, CASH, Object.fromEntries(g.accounts.filter((a) => a.kind === "expense" && !a.ownerOnly).map((a) => [a.code, a.name])));
const DONE: State[] = ["ok", "confirmed", "not_applicable"];

/** Why the month can't close yet, in words anyone in the company may read, or null. */
export async function closingProblems(b: Books, period: string): Promise<string | null> {
  const open = controls(await gather(b, period), false).filter((c) => c.n !== 18 && !DONE.includes(c.state)), blocked = open.filter((c) => c.state === "blocked"), wait = open.filter((c) => c.state === "needs_person");
  if (!open.length) return null;
  return [`The month ${period} can't close yet.`, ...blocked.map((c) => `${c.title}: ${c.detail}`), wait.length ? `The accountant still has to check: ${wait.map((c) => c.title.toLowerCase()).join(", ")}.` : ""].filter(Boolean).join(" ");
}
export type Status = "Draft" | "Awaiting customer clarification" | "Awaiting accountant review" | "Blocked" | "Closed" | "Closed with documented minor exceptions" | "Reopened with authorization";
export function statusOf(g: Gathered, full: boolean): Status {
  if (g.isClosed) return g.exceptions.some((x) => x.resolution === null && x.severity === "minor") ? "Closed with documented minor exceptions" : "Closed";
  if (g.reopened.length) return "Reopened with authorization";
  if (!g.started) return "Draft";
  if (g.questions) return "Awaiting customer clarification";
  return controls(g, full).some((c) => c.state === "blocked") ? "Blocked" : "Awaiting accountant review";
}

/** Every report of one month. Income, debts and the owner's money are shown as positive, as people read them. */
export function reports(g: Gathered, full: boolean) {
  const end = sums(g, g.entries), month = sums(g, g.month), flip = (a: Account) => (["liability", "equity", "income"].includes(a.kind) ? -1n : 1n), draft = (code: string) => (isProposed(code) ? { proposed: true } : {});
  const rows = (from: Map<string, bigint>, kind: Account["kind"], keep: (c: string) => boolean = () => true) => g.accounts.filter((a) => a.kind === kind && keep(a.code) && (from.get(a.code) ?? 0n) !== 0n).map((a) => ({ code: a.code, name: a.name, amount: fromUnits(from.get(a.code)! * flip(a)), ...draft(a.code) }));
  const tot = (r: { amount: string }[]) => add(["0", ...r.map((x) => x.amount)]), plus = (sign: 1n | -1n) => fromUnits([...end.values()].filter((u) => u * sign > 0n).reduce((a, b) => a + b * sign, 0n));
  const income = rows(month, "income"), direct = rows(month, "expense", (c) => c.startsWith("5")), running_costs = rows(month, "expense", (c) => !c.startsWith("5")), gross_profit = add([tot(income), negate(tot(direct))]), result = add([gross_profit, negate(tot(running_costs))]);
  const assets = rows(end, "asset"), liabilities = rows(end, "liability"), equity = rows(end, "equity"), soFar = fromUnits(-g.accounts.filter((a) => a.kind === "income" || a.kind === "expense").reduce((n, a) => n + (end.get(a.code) ?? 0n), 0n));
  const figures = (n: number) => g.checks.find((c) => c.control === n && !c.late && c.state === "confirmed")?.figures ?? null, stock = figures(11);
  return {
    period: g.period, currency: g.currency, status: statusOf(g, full), version: g.reopened.length + 1,
    rules: "These rules are drafts that no accountant has approved. Every figure is provisional until the accountant signs the month.",
    trial_balance: { rows: g.accounts.filter((a) => (end.get(a.code) ?? 0n) !== 0n).map((a) => { const u = end.get(a.code)!; return { code: a.code, name: a.name, debit: u > 0n ? fromUnits(u) : null, credit: u < 0n ? fromUnits(-u) : null, ...draft(a.code) }; }), debit: plus(1n), credit: plus(-1n) },
    profit_and_loss: { income, direct_costs: direct, gross_profit, running_costs, result },
    balance_sheet: { assets, liabilities, equity, result_since_the_books_began: soFar, total_assets: tot(assets), total_liabilities_and_equity: add([tot(liabilities), tot(equity), soFar]) },
    bank_reconciliation: bankRows(g, figures(3)).map(({ files: _, ...b }) => b),
    card_and_wallet: { on_its_way: balance(g, CARDS), settlement: figures(4) },
    cash: { boxes: CASH.map((c) => ({ code: c, books: balance(g, c) })).filter((b) => !isZero(b.books)), counted: figures(5) },
    receivables: ages(g.entries, RECEIVABLE, g.range.to), payables: ages(g.entries, PAYABLE, g.range.to),
    stock: stock ? { ...stock, ...stockSum(g, stock) } : null,
    tax: { balances: g.accounts.filter((a) => reviewKind(a) === "tax" && (end.get(a.code) ?? 0n) !== 0n).map((a) => ({ code: a.code, name: a.name, amount: fromUnits(end.get(a.code)! * flip(a)) })), warnings: warnings(g), note: "Warnings only. No tax was worked out, and no law or rate here has been verified." },
    exceptions: g.exceptions.filter((x) => full || !x.confidential).map(({ confidential, ...x }) => ({ ...x, ...(full && confidential ? { confidential } : {}) })),
    checklist: controls(g, full).map(({ asks: _a, byCode: _b, ...c }) => c), approvals: g.approvals, reopened: g.reopened,
    material: material({ revenue: revenueOf(g), profit: result }),
    to_sample: sample(g.month.filter((e) => !g.approved.has(e.id)).map((e) => e.id), g.exceptions.some((x) => !x.confidential && x.resolution === null), `${g.id}:${g.period}`),
  };
}
export type Reports = ReturnType<typeof reports>;

const Figures = z.record(z.string().max(40), z.string().refine(isDecimal, "Write amounts as decimals, such as 12500.00.").transform(normal)).refine((f) => Object.keys(f).length <= 12, "Too many amounts.");
export const CheckInput = z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), control: z.number().int().min(1).max(18), state: z.enum(["confirmed", "not_applicable", "failed"]), note: z.string().trim().min(5, "Say in a few words what you checked.").max(500), figures: Figures.default({}) });
/** The accountant's word on one check. It is refused when code decides the check, or when the figures don't agree. */
export async function recordCheck(b: Books, x: z.infer<typeof CheckInput>): Promise<Control> {
  if (b.t.agent || !b.t.authority) throw new AppError("FORBIDDEN", "Only the accountant, with a written authority, can do this.");
  const g = await gather(b, x.period), find = (checks: Check[]) => controls({ ...g, checks }, true).find((c) => c.n === x.control)!, was = find(g.checks);
  if (g.isClosed) throw new AppError("CONFLICT", "This month is closed.");
  if (was.byCode || x.control === 18) throw new AppError("CONFLICT", "The product works this one out by itself. Nobody can confirm it by hand.");
  const missing = x.state === "confirmed" ? was.asks.filter((a) => !(a in x.figures)) : [];
  if (missing.length) throw new AppError("INVALID_INPUT", `Give these amounts too: ${missing.join(", ").replaceAll("_", " ")}.`);
  if (x.control === 3 && x.state === "not_applicable") throw new AppError("INVALID_INPUT", "A bank account always has to reconcile. Give its closing balance.");
  const now = find([...g.checks.filter((c) => c.control !== x.control), { control: x.control, state: x.state, note: x.note, figures: x.figures, checked_by: b.t.userId, at: "", late: false }]);
  if (x.state === "confirmed" && now.state === "blocked") throw new AppError("INVALID_INPUT", `The figures don't agree. ${now.detail}`);
  await b.q((q) => q("INSERT INTO closing_checks (company_id, period, control, state, note, figures, checked_by) VALUES ($1,$2,$3,$4,$5,$6,$7)", [b.t.companyId, x.period, x.control, x.state, x.note, JSON.stringify(x.figures), b.t.userId]));
  return now;
}
