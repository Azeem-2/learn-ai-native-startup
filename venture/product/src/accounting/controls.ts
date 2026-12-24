// What a person must see about one entry before it is booked, by the accountant's draft rules. Each finding names its rule.
// A finding only ever makes us ask. None of them says the entry is right, and none decides a tax question.
import { add, magnitude, toUnits } from "../core/money.ts";
import type { Account, Entry, NewEntry } from "../dsor/port.ts";
import { BANK_FEES, CARDS, CASH, limit, limitUnits, PAYABLE, RECEIVABLE, reviewKind, reviewReason, TRANSFERS } from "./policy.ts";

export interface Finding { rule: string; say: string; partner?: boolean }
export interface Surroundings {
  accounts: Account[]; currency: string; business: string | null;
  /** The same books, from six months before the entry to the end of its month. */
  history: Entry[];
  /** What a cash box holds at the end of the entry's day, without this entry. */
  holds(account: string): Promise<string>;
}
export const nameOf = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();
export const historyFrom = (date: string) => { const d = new Date(`${date.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - Number(limit("supplier_history_months"))); return d.toISOString().slice(0, 10); };
const words = (list: string) => new RegExp(`\\b(?:${list})\\b`, "i");
const SAYS = {
  loan: words("loans?|financ(?:e|ed|ing)|murabaha|ijarah|musharakah?|instal?lments?|leas(?:e|ing)|qarz|emi"), early: words("advances?|deposit|booking|token|bayana|peshgi|prepaid"),
  back: words("refund(?:ed)?|reversal|reversed|credit note|rebate|discount|chargeback|money back"), pay: words("salar(?:y|ies)|wages?|payroll|tankhwah|staff advance"),
  tax: words("fbr|pra|sales tax|gst|wht|withholding|income tax|customs|eobi|tax claim"), months: words("annual|yearly|insurance|one year|12 months|\\d+ months"),
  owner: words("owner(?:'s)?|partner|director|capital|savings|family"), personal: words("owner(?:'s)?|school|tuition|personal|home|house|residen(?:ce|tial)|jewell?ery|family"),
  repaid: words("reimburs(?:e|ed|ement)|paid back to the owner|pay back the owner"), move: words("own accounts?|internal transfer|self transfer|branch transfer|cash deposit|cash withdrawal|atm|contra"),
  lost: words("damaged?|spoil(?:ed|age)?|expired?|wast(?:e|age)|shrinkage|shortage|stolen|theft|broken"), asset: words("refrigerator|fridge|freezer|oven|generator|inverter|solar|laptop|computer|printer|machine|equipment|furniture|vehicle|van|motorcycle|air conditioner|cctv|shelving"),
  shop: words("super\\s?store|super\\s?market|hyper\\s?market|mart|department(?:al)? store|cash (?:and|&) carry|online marketplace"), money: /\b(?:usd|eur|gbp|aed|sar|cny)\b|[$€£]\s?\d/i,
  bounced: words("bounced|dishonou?red|returned cheque|cheque returned"), unknown: words("unknown|unclear|misc(?:ellaneous)?|not sure"),
};
const GENERIC = /^(?:atm|ibft|transfer|cash|raast|withdrawal|deposit|online|payment|funds?|ft|cheque|chq|to|from|via|mobile|banking|bank|\d+|\s|[-/:.*#])+$/i;

export async function reviewEntry(e: Pick<NewEntry, "date" | "memo" | "counterparty" | "lines" | "documentId">, s: Surroundings): Promise<Finding[]> {
  const out: Finding[] = [], find = (rule: string, say: string, partner = false) => { if (!out.some((f) => f.say === say)) out.push({ rule, say, ...(partner ? { partner } : {}) }); };
  const of = (code: string) => s.accounts.find((a) => a.code === code)!, units = (a: string) => toUnits(a), month = e.date.slice(0, 7), text = `${e.memo} ${e.counterparty ?? ""}`, has = (k: keyof typeof SAYS) => SAYS[k].test(text);
  const own = e.lines.filter((l) => l.currency === s.currency), total = magnitude(debits(own)), over = limitUnits("individual_review_above"), enhanced = limitUnits("enhanced_review_from"), cur = s.currency;
  const costs = e.lines.filter((l) => of(l.account).kind === "expense" && units(l.amount) > 0n), costsBack = e.lines.filter((l) => of(l.account).kind === "expense" && units(l.amount) < 0n && l.account !== "5030"), income = e.lines.filter((l) => of(l.account).kind === "income" && units(l.amount) < 0n);
  const isMoney = (code: string) => CASH.includes(code) || Boolean(of(code).bank), moneyIn = e.lines.some((l) => isMoney(l.account) && units(l.amount) > 0n), moneyOut = e.lines.some((l) => isMoney(l.account) && units(l.amount) < 0n);
  const touches = (...codes: string[]) => e.lines.some((l) => codes.includes(l.account)), kinds = new Set(e.lines.map((l) => reviewKind(of(l.account))).filter((k) => k !== null));
  const feesOnly = costs.length > 0 && costs.every((l) => l.account === BANK_FEES), moving = e.lines.every((l) => isMoney(l.account) || l.account === TRANSFERS);

  // 1. Accounts that always need the accountant, at any amount.
  for (const k of kinds) find(...reviewReason(k));
  // 2. Size, alone and together with the month's other payments to the same name.
  if (total >= enhanced) find("R19", `It is ${limit("enhanced_review_from")} ${cur} or more, so the accounting partner checks it.`, true);
  else if (total > over) find("R19", `It is over ${limit("individual_review_above")} ${cur}, so a person checks it.`);
  const who = nameOf(e.counterparty), past = who ? s.history.filter((x) => nameOf(x.counterparty) === who) : [], size = (x: Entry) => magnitude(debits(x.lines.filter((l) => l.currency === cur)));
  const out_ = (x: Pick<Entry, "lines">) => x.lines.some((l) => isMoneyCode(s.accounts, l.account) && units(l.amount) < 0n);
  if (moneyOut && who && !moving) {
    const together = past.filter((x) => x.date.startsWith(month) && out_(x)).reduce((n, x) => n + size(x), total);
    if (together !== total && together >= enhanced && total < enhanced) find("R19", `This month's payments to this name add up to ${limit("enhanced_review_from")} ${cur} or more, so the accounting partner checks it.`, true);
    else if (together !== total && together > over && total <= over) find("R19", `This month's payments to this name add up to over ${limit("individual_review_above")} ${cur}, so a person checks it.`);
    const before = past.filter((x) => x.date.slice(0, 7) < month && out_(x)), sum = before.reduce((n, x) => n + size(x), 0n), [times, part] = limit("unusual_times_average").split(".");
    if (before.length && total * BigInt(before.length) * 10n > sum * BigInt(times + (part ?? "0"))) find("R19", `It is more than ${limit("unusual_times_average")} times what this name usually costs.`);
    if (before.length && total * BigInt(before.length) - sum > limitUnits("supplier_spike") * BigInt(before.length)) find("R19", `It is over what this name usually costs by more than ${limit("supplier_spike")} ${cur}.`);
  }
  if (who && (moneyIn || moneyOut) && !moving && past.some((x) => x.date.startsWith(month) && x.date !== e.date && size(x) === total && (moneyOut ? out_(x) : x.lines.some((l) => isMoneyCode(s.accounts, l.account) && units(l.amount) > 0n))))
    find("R02", "The same amount for this name is in the books earlier this month. Was it really paid twice?");
  // 3. The paper behind it.
  if (!e.documentId && !moving && !feesOnly && (total > limitUnits("receipt_above") || (kinds.size > 0 && !(kinds.size === 1 && kinds.has("suspense"))))) find("R31", "No receipt or invoice is linked, and this needs one.");
  if (!e.documentId && !moving && e.lines.some((l) => CASH.includes(l.account) && units(l.amount) < 0n)) find("R41", "Cash left with no paper for it.");
  // 4. Who it was for.
  const counted = [...costs, ...income, ...costsBack], usual = new Set(past.flatMap((x) => x.lines.filter((l) => ["expense", "income"].includes(of(l.account)?.kind ?? "")).map((l) => l.account)));
  if (GENERIC.test(e.counterparty ?? e.memo) || (!who && GENERIC.test(e.memo))) find("R03", "The bank's words don't say what it was for.");
  if (touches(RECEIVABLE, PAYABLE) && !who) find("R26", "Say who owes this, or who is owed.");
  else if (counted.length && !who) find("R01", "It has no name, so nobody can tell who was paid or who paid.");
  if (counted.length && who && !feesOnly) {
    if (!past.length) find("R04", "This name is new in these books.");
    else if (usual.size && counted.some((l) => !usual.has(l.account))) find("R04", "This name usually goes to another account.");
    if (usual.size > 1 && !e.documentId) find("R04", "This supplier sells several kinds of things, so the receipt decides.");
  }
  if (costs.length === 1 && has("shop") && total > limitUnits("split_invoice_above")) find("R05", "A general shop sells many kinds of things. Split the bill by what was bought.");
  // 5. Words that don't fit the accounts. They can be wrong, so they only ask.
  if (costs.length || income.length || costsBack.length) {
    if (has("loan") && !kinds.has("loan") && !touches("1500", "1120")) find("R12", "The words sound like a loan, and no loan account is used.");
    if (has("pay") && !kinds.has("payroll")) find("R15", "The words sound like pay, and no payroll account is used.");
    if (has("tax") && !kinds.has("tax")) find("R14", "The words sound like tax, and no tax account is used.");
    if (has("lost") && !kinds.has("stock-loss") && !touches("2010", "5030")) find("R42", "The words sound like lost stock, and no account for lost stock is used.");
    if (has("move") && !touches(TRANSFERS)) find("R09", "Moving your own money or goods is neither income nor a cost.");
    if (has("money") && !costs.some((l) => l.account === BANK_FEES) && !kinds.has("foreign")) find("R17", "The words name another currency. Show the rate, and the bank's fee on its own line.");
    if (has("unknown")) find("R20", "Nobody seems to know what this was for. Then it belongs in the unresolved accounts.");
  }
  if (income.length) {
    if (has("early") && !touches("2100")) find("R36", "The words sound like money paid early. It isn't a sale until the goods are handed over.");
    if (has("back")) find("R08", "Money or credit that comes back isn't a sale. It lowers what was bought.");
    if (has("owner")) find("R06", "Money from an owner, a partner or a director isn't a sale. It is their own money.");
    if (has("asset") && s.business !== "hardware") find("R13", "Selling equipment isn't a normal sale.");
    if (moneyIn && !CASH.some((c) => e.lines.some((l) => l.account === c && units(l.amount) > 0n)) && e.lines.length === 2) find("R10", "Money that reaches the bank isn't a sale by itself. Show the sale in full, and the fees and refunds on their own lines.");
    if (who && openWith(s.history, RECEIVABLE, who) > 0n && !touches(RECEIVABLE)) find("R26", "This customer still owes an invoice. Their payment isn't a new sale.");
  }
  if (costs.length) {
    if (has("early") && !touches("1110", "1120", "1160", "1300")) find("R37", "The words sound like an advance or a deposit. It isn't a cost until something is delivered.");
    if (has("back") && !touches("4090")) find("R10", "Money given back to a customer lowers sales. It isn't a cost.");
    if (has("personal")) find("R06", "It may be the owner's own spending.");
    if (has("repaid")) find("R07", "Paying the owner back isn't a cost again.");
    if (has("bounced")) find("R26", "A returned cheque is still owed by the customer. It isn't a cost.");
    if (has("months") && total >= limitUnits("prepayment_from") && !touches("1300", "2200")) find("R16", "It may cover several months. Each month gets its own share.");
    if (costs.some((l) => magnitude(l.amount) >= limitUnits("capitalize_from") && (l.account === "6060" || has("asset")))) find("R13", "It may be something that lasts for years, and not a cost of one month.");
    if (moneyOut && who && openWith(s.history, PAYABLE, who) < 0n && !touches(PAYABLE)) find("R27", "A bill from this name is still open. Paying it isn't a new cost.");
  }
  if (costsBack.length && (moneyIn || touches(CARDS))) find("R08", "Money that came in is on a cost account. Which purchase does it take back?");
  // 6. Cash and the shop's own accounts.
  if (new Set(e.lines.filter((l) => of(l.account).bank).map((l) => l.account)).size > 1) find("R09", "Two of your own accounts are in one entry. Use 1090, with one entry for each side.");
  for (const box of new Set(e.lines.filter((l) => CASH.includes(l.account)).map((l) => l.account))) {
    const change = e.lines.filter((l) => l.account === box && l.currency === cur).reduce((n, l) => n + units(l.amount), 0n);
    if (change < 0n && units(await s.holds(box)) + change < 0n) find("R29", "There wouldn't be enough cash in this box for it.");
  }
  return out;
}
const debits = (lines: { amount: string }[]) => add(lines.map((l) => l.amount).filter((a) => toUnits(a) > 0n));
const isMoneyCode = (accounts: Account[], code: string) => CASH.includes(code) || Boolean(accounts.find((a) => a.code === code)?.bank);
const openWith = (history: Entry[], account: string, who: string) => history.filter((x) => nameOf(x.counterparty) === who).flatMap((x) => x.lines).filter((l) => l.account === account).reduce((n, l) => n + toUnits(l.amount), 0n);

const BY = { cheque: /\b(?:chq|cheque|check|clearing)\b/i, card: /\b(?:pos|card|merchant|settlement|visa|mastercard)\b/i };
export type Method = "cheque" | "card" | "transfer";
/** How the money moved, from the bank's own words. When they don't say, it is a transfer, which allows the fewest days. */
export const methodOf = (words: string): Method => (BY.cheque.test(words) ? "cheque" : BY.card.test(words) ? "card" : "transfer");
/** Monday to Friday. Public holidays aren't known here, so a holiday can only make us ask. */
export function daysApart(a: string, b: string, working: boolean): number {
  const [from, to] = [a, b].sort() as [string, string], days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (!working) return days;
  let n = 0;
  for (let i = 1; i <= days; i++) if (![0, 6].includes(new Date(Date.parse(from) + i * 86_400_000).getUTCDay())) n++;
  return n;
}
/** What speaks against one match: nothing but the amount agrees, or the days are too far apart for this kind of payment. */
export function reviewMatch(line: { date: string; description: string; reference: string | null }, entry: Pick<Entry, "date" | "memo" | "counterparty">): Finding[] {
  const out: Finding[] = [], numbers = (s: string) => new Set(s.toUpperCase().match(/[A-Z0-9/-]*\d[A-Z0-9/-]*/g)?.filter((x) => x.replace(/\D/g, "").length >= 3) ?? []), theirs = numbers(`${entry.memo} ${entry.counterparty ?? ""}`);
  const reference = [...numbers(`${line.description} ${line.reference ?? ""}`)].some((x) => theirs.has(x)), who = nameOf(entry.counterparty), bank = nameOf(line.description);
  const name = who !== "" && who.split(" ").filter((w) => w.length > 2).some((w) => ` ${bank} `.includes(` ${w} `));
  if (!name && !reference) out.push({ rule: "R03", say: "Only the amount agrees. Neither the name nor a reference number does." });
  const by = methodOf(line.description), most = Number(limit(`match_${by}_days`)), apart = daysApart(line.date, entry.date, by !== "cheque");
  if (apart > most) out.push({ rule: "R03", say: `They are further apart than the ${most} ${by === "cheque" ? "" : "working "}days for a ${by} payment.` });
  return out;
}
/** The parts of the accounts a month can't close with. */
