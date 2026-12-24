// The commands the door accepts: what each needs, what it holds while in flight, and which rules apply.
import { z } from "zod";
import { add, isDecimal, magnitude, normal, toUnits } from "../core/money.ts";
import type { Permission } from "../core/roles.ts";
import type { Query } from "../core/db.ts";
import type { Tenant } from "../core/tenant.ts";
import type { RuleRef, Rules } from "../ksor/rules.ts";
import { Reference } from "../accounting/authority.ts";
import { closingProblems } from "../accounting/closing.ts";
import { daysApart, historyFrom, methodOf, nameOf as name, reviewEntry, reviewMatch, type Finding } from "../accounting/controls.ts";
import { bankCodes, bankOf, periodRange, type Alongside, type LedgerPort, type Match } from "./port.ts";

const Amount = z.string().refine(isDecimal, "Write the amount as a decimal, such as 12.50.").transform(normal);
const Currency = z.string().regex(/^[A-Z]{3}$/, "Use a three-letter currency code, such as USD.");
export const DateOnly = z.iso.date();
export const Period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Write the month as yyyy-mm.");
const Rule = z.object({ document: z.string().max(200), version: z.string().max(64) });

export const PostEntry = z.object({
  date: DateOnly, memo: z.string().trim().min(1).max(300), counterparty: z.string().trim().max(200).nullable().default(null),
  lines: z.array(z.object({ account: z.string().max(20), amount: Amount, currency: Currency })).min(2).max(40),
  documentId: z.uuid().nullable().default(null), bankLineId: z.uuid().nullable().default(null),
  rule: Rule.nullable().default(null), // the rule the category came from. The door checks it.
});
/** How many days a bank line and its entry may be apart before we stop warning about a double. The founder's choice, 2026-12-14. */
const NEARBY = 10;
const near = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
/** Invoice and receipt numbers in someone's words: at least three signs, one of them a digit. A date or a year isn't one. */
const references = (...texts: (string | null | undefined)[]) => new Set(texts.flatMap((s) => s?.toUpperCase().match(/[A-Z0-9][A-Z0-9/-]{2,}/g) ?? []).filter((x) => /\d/.test(x) && !/^(19|20)\d\d([-/]\d\d?){0,2}$/.test(x)));
type Seen = { counterparty: string | null; memo: string };
/** How two records of the same money compare. It only ever adds to a warning: a difference never takes one away. */
function alike(a: Seen, b: Seen): { points: number; words: string } {
  const who = name(a.counterparty) && name(b.counterparty) ? name(a.counterparty) === name(b.counterparty) : null, mine = references(a.memo, a.counterparty), theirs = references(b.memo, b.counterparty);
  const ref = mine.size && theirs.size ? [...mine].some((x) => theirs.has(x)) : null;
  const says = (what: string, v: boolean | null) => (v === null ? [] : [`${what} is ${v ? "the same" : "different"}`]);
  return { points: (who === null ? 0 : who ? 1 : -1) + (ref === null ? 0 : ref ? 2 : -2), words: [...says("the name", who), ...says("the reference number", ref)].join(" and ") };
}
/** Someone else's words, on one short line. */
const plain = (s: string) => s.replace(/[\s`<>#]+/g, " ").trim().slice(0, 60);
export const MatchBankLine = z.object({ bankLineId: z.uuid(), entryId: z.uuid() });
export const ClosePeriod = z.object({ period: Period });
export const ReopenPeriod = z.object({ period: Period, reason: z.string().trim().min(10, "Say why, in ten characters or more.").max(500), evidenceRef: Reference });
export const AttachDocument = z.object({ objectKey: z.string().max(300), sha256: z.string().regex(/^[0-9a-f]{64}$/), contentType: z.enum(["image/jpeg", "image/png", "application/pdf"]) });
export const ImportBankLines = z.object({ lines: z.array(z.object({
  sourceId: z.string().min(1).max(100), date: DateOnly, description: z.string().trim().min(1).max(300), amount: Amount, currency: Currency, reference: z.string().max(100).nullable().default(null), account: z.string().max(20).optional(),
})).min(1).max(500) });

/** What the rules say about one command, on the state just read. */
export interface Verdict { outcome: "ALLOW" | "REQUIRE_APPROVAL" | "DENY"; reasons: string[]; rules: RuleRef[]; /** Only the accounting partner may say yes. */ partner?: boolean }
export interface Context { t: Tenant; port: LedgerPort; rules: Rules; currency: string; q: <T>(work: (q: Query) => Promise<T>) => Promise<T> }

interface Operation<I, R> {
  permission: Permission;
  input: z.ZodType<I, any>;
  /** What must not have two commands in flight at once. */
  resource(input: I): string | null;
  judge(input: I, c: Context): Promise<Verdict>;
  run(port: LedgerPort, t: Tenant, key: string, input: I, alongside?: Alongside<R>): Promise<R>;
}
const define = <I, R>(o: Operation<I, R>) => o;
const deny = (reason: string): Verdict => ({ outcome: "DENY", reasons: [reason], rules: [] });

/** The accountant's findings as the reviewer reads them, with the number of the rule behind each. */
const written = (found: Finding[]) => found.map((f) => `${f.say} (rule ${Number(f.rule.slice(1))})`);
export const debits = (lines: { amount: string }[]) => add(lines.map((l) => l.amount).filter((a) => toUnits(a) > 0n));

/** What our books say happened on the bank account, and the bank's own statement doesn't show. It names nothing only the owner may see. */
async function againstTheBank(t: Tenant, port: LedgerPort, period: string): Promise<string> {
  const range = periodRange(period), [accounts, entries, lines] = await Promise.all([port.listAccounts(t), port.listEntries(t, range), port.listBankLines(t, range)]);
  if (!lines.length) return "No bank lines were added for this month, so nothing was checked against the bank.";
  const banks = bankCodes(accounts), secret = new Set(accounts.filter((a) => a.ownerOnly).map((a) => a.code));
  const loose = entries.filter((e) => !e.bankLineId && e.lines.some((l) => banks.includes(l.account)));
  if (!loose.length) return "Every entry on the bank account is also on the bank's statement.";
  const seen = loose.filter((e) => !e.lines.some((l) => secret.has(l.account))), hidden = loose.length - seen.length, more = seen.length - 3;
  const named = [...seen.slice(0, 3).map((e) => `${e.date}, ${plain(e.counterparty ?? e.memo).slice(0, 30)}, ${debits(e.lines)} ${e.lines[0]!.currency}`), ...(more > 0 ? [`and ${more} more`] : []), ...(hidden ? [`and ${hidden} that only the owner can see`] : [])];
  return `${loose.length} ${loose.length === 1 ? "entry on the bank account is" : "entries on the bank account are"} not on the bank's statement: ${named.join("; ")}. Each one is either not paid yet or booked twice.`;
}

export const OPERATIONS = {
  post_entry: define<z.infer<typeof PostEntry>, { entryId: string }>({
    permission: "post_entry", input: PostEntry,
    resource: (e) => (e.bankLineId ? `bank-line:${e.bankLineId}` : null),
    async judge(e, { t, port, rules, currency, q }) {
      const period = e.date.slice(0, 7);
      if (await port.isClosed(t, period)) return deny(`The month ${period} is closed. Post a correction in an open month.`);
      const accounts = await port.listAccounts(t);
      const unknown = e.lines.find((l) => !accounts.some((a) => a.code === l.account));
      if (unknown) return deny(`There is no account ${unknown.account}. Call list_accounts for the ones this company has.`);
      const totals = new Map<string, bigint>();
      for (const l of e.lines) totals.set(l.currency, (totals.get(l.currency) ?? 0n) + toUnits(l.amount));
      if ([...totals.values()].some((v) => v !== 0n)) return deny("The entry's debits and credits don't balance.");

      const reasons: string[] = [], used: RuleRef[] = [];
      // An entry for a bank line shows the bank's own money on the bank's own account. Without this, 50 could stand for 5,000.
      if (e.bankLineId) {
        const line = (await port.listBankLines(t, { from: near(e.date, -366), to: near(e.date, 366) })).find((l) => l.id === e.bankLineId);
        if (!line) return deny("There is no such bank line near this date in this company.");
        const bank = bankOf(accounts, line), shown = e.lines.filter((l) => l.account === bank && l.currency === line.currency).reduce((sum, l) => sum + toUnits(l.amount), 0n);
        if (shown !== toUnits(line.amount)) return deny(`The bank line is ${line.amount} ${line.currency}, and the entry doesn't show the same money on account ${bank}.`);
        if (line.date.slice(0, 7) !== period) reasons.push(`The bank line is dated ${line.date}, in another month than this entry, so the two months won't agree with the bank.`);
      }
      const foreign = e.lines.find((l) => l.currency !== currency);
      if (foreign) reasons.push(`It is in ${foreign.currency}, and this company keeps its books in ${currency}.`);
      const total = debits(e.lines);
      const limit = rules.withinLimit(total, currency);
      if (limit.rule) used.push(limit.rule);
      if (!limit.allowed) reasons.push(limit.rule ? `${total} ${currency} is over the limit the rule allows without a person.` : "No approved rule says what may be posted without a person.");

      // The caller may say which rule gave the category. The door works it out again and trusts only its own answer.
      const counted = e.lines.filter((l) => ["expense", "income"].includes(accounts.find((a) => a.code === l.account)!.kind));
      const ruled = e.counterparty && counted.length === 1 ? rules.categoryFor(e.counterparty, toUnits(counted[0]!.amount) > 0n ? "-1" : "1") : null;
      if (ruled && ruled.account === counted[0]!.account) used.push(ruled.rule);
      else reasons.push("No approved rule gives this category.");
      if (e.rule && !rules.isCurrent(e.rule)) reasons.push("It cites a rule that is not an approved, current rule.");

      const same = (await port.listEntries(t, { from: e.date, to: e.date })).find((x) => (x.counterparty ?? "").toLowerCase() === (e.counterparty ?? "").toLowerCase() && e.counterparty && x.lines[0]?.currency === e.lines[0]!.currency && magnitude(debits(x.lines)) === magnitude(total));
      // The same entry the other way round takes the first one out of the books. Whoever approves should know which one, and ask why.
      const undoes = same && same.lines.length === e.lines.length && e.lines.every((l) => same.lines.some((x) => x.account === l.account && toUnits(x.amount) === -toUnits(l.amount)));
      if (same && undoes) reasons.push(`It takes back ${same.date}, ${plain(same.counterparty ?? same.memo)}, ${debits(same.lines)} ${same.lines[0]!.currency}, out of the books. Ask why, if you don't know.`);
      else if (same) reasons.push(`It may be a duplicate: entry ${same.id} has the same date, name and amount${{ "-1": ", but a different reference number", "3": ", and the same reference number" }[alike(e, same).points] ?? ""}.`);
      // This entry is for a bank line. If the books already show that money and no bank line is linked to it, it is probably the same payment.
      const assets = new Set(accounts.filter((a) => a.kind === "asset").map((a) => a.code)), secret = new Set(accounts.filter((a) => a.ownerOnly).map((a) => a.code));
      const money = e.bankLineId ? e.lines.filter((l) => assets.has(l.account)) : [];
      const there = money.length ? (await port.listEntries(t, { from: near(e.date, -NEARBY), to: near(e.date, NEARBY) })).filter((x) => !x.bankLineId && x.lines.some((l) => money.some((m) => m.account === l.account && m.currency === l.currency && toUnits(m.amount) === toUnits(l.amount))))
        .sort((a, b) => alike(e, b).points - alike(e, a).points)[0] : undefined; // several can show the same money: name the likeliest
      const private_ = there?.lines.some((l) => secret.has(l.account)), compared = there && !private_ ? alike(e, there).words : "";
      if (there) reasons.push(`The books may already have this: ${[there.date, ...(private_ ? [] : [plain(there.counterparty ?? there.memo)]), `${debits(there.lines)} ${there.lines[0]!.currency}`].join(", ")}, with no bank line yet.${compared ? ` On that entry ${compared}.` : ""} If it is the same payment, approving this would count it twice.`);
      let partner = false;
      if (t.pack) {
        const [company] = await q((sql) => sql("SELECT business_type FROM companies WHERE company_id = $1", [t.companyId]));
        const found = await reviewEntry(e, { accounts, currency, business: company?.business_type ?? null, history: await port.listEntries(t, { from: historyFrom(e.date), to: periodRange(period).to }),
          holds: async (account) => (await port.balances(t, { from: "1900-01-01", to: e.date })).find((b) => b.account === account && b.currency === currency)?.amount ?? "0.00" });
        reasons.push(...written(found));
        partner = found.some((f) => f.partner);
      }
      return { outcome: reasons.length ? "REQUIRE_APPROVAL" : "ALLOW", reasons, rules: used, partner };
    },
    run: (port, t, key, e, alongside) => port.postEntry(t, key, e, alongside),
  }),
  match_bank_line: define<z.infer<typeof MatchBankLine>, Match>({
    permission: "match_bank_line", input: MatchBankLine, resource: (m) => `bank-line:${m.bankLineId}`,
    async judge(m, { t, port, rules }) {
      const found = await port.pair(t, m);
      if (!found) return deny("There is no such bank line or entry in this company.");
      const { line, entry } = found, bank = bankOf(await port.listAccounts(t), line);
      if (!entry.lines.some((l) => l.account === bank && l.currency === line.currency && toUnits(l.amount) === toUnits(line.amount))) return deny(`That entry doesn't show the same money on the bank account ${bank}.`);
      const window = rules.matchWindow(methodOf(`${line.description} ${line.reference ?? ""}`)), days = daysApart(line.date, entry.date, window?.working ?? false), doubts = t.pack ? written(reviewMatch(line, entry)) : [];
      if (window && days <= window.days && !doubts.length) return { outcome: "ALLOW", reasons: [], rules: [window.rule] };
      // A reviewer can only judge a match they can see. The name on an owner-only entry stays with the owner.
      const secret = (await port.listAccounts(t)).filter((a) => a.ownerOnly).map((a) => a.code), hidden = entry.lines.some((l) => secret.includes(l.account));
      const both = `The bank line is ${line.date}, ${plain(line.description)}, ${line.amount} ${line.currency}. The entry is ${entry.date}${hidden ? "" : `, ${plain(entry.counterparty ?? entry.memo)}`}, ${debits(entry.lines)} ${entry.lines[0]?.currency ?? ""}.`;
      if (!window) return { outcome: "REQUIRE_APPROVAL", reasons: [both, "No approved rule says how far apart a bank line and its entry may be.", ...doubts], rules: [] };
      return { outcome: "REQUIRE_APPROVAL", reasons: [both, ...(days > window.days ? [`The bank line and the entry are ${days} ${window.working ? "working " : ""}days apart, more than the rule allows.`] : []), ...doubts], rules: [window.rule] };
    },
    run: (port, t, key, m, alongside) => port.matchBankLine(t, key, m, alongside),
  }),
  close_period: define<z.infer<typeof ClosePeriod>, { period: string }>({
    permission: "close_period", input: ClosePeriod, resource: (i) => `period:${i.period}`,
    async judge({ period }, { t, port, q, currency }) {
      if (await port.isClosed(t, period)) return deny(`The month ${period} is already closed.`);
      if (periodRange(period).to >= new Date().toISOString().slice(0, 10)) return deny(`The month ${period} hasn't ended, so it can't be closed yet.`);
      const open = (await port.listBankLines(t, periodRange(period))).filter((l) => !l.entryId).length;
      if (open) return deny(`${open} bank line${open === 1 ? " has" : "s have"} no entry yet. Match or post ${open === 1 ? "it" : "them"} first.`);
      const [waiting] = await q((sql) => sql("SELECT count(*)::int AS n FROM proposals WHERE company_id = $1 AND operation = 'post_entry' AND state IN ('CLAIMED','PENDING_APPROVAL','EXECUTING','OUTCOME_UNKNOWN') AND payload->>'date' LIKE $2", [t.companyId, `${period}-%`]));
      if (waiting!.n) return deny(`${waiting!.n} posting${waiting!.n === 1 ? " is" : "s are"} still waiting for this month.`);
      if (t.pack) { const problem = await closingProblems({ t, port, q }, period); if (problem) return deny(problem); }
      // The month's totals are in the company's own currency. What isn't in it is said before anyone signs.
      const foreign = (await port.listEntries(t, periodRange(period))).filter((x) => x.lines.some((l) => l.currency !== currency)).length;
      const left = foreign ? [`${foreign} ${foreign === 1 ? "entry is" : "entries are"} in another currency and not in the ${currency} totals.`] : [];
      return { outcome: "REQUIRE_APPROVAL", reasons: ["Closing a month always needs the reviewer's sign-off.", await againstTheBank(t, port, period), ...left], rules: [] };
    },
    run: (port, t, key, i, alongside) => port.closePeriod(t, key, i.period, alongside),
  }),
  reopen_period: define<z.infer<typeof ReopenPeriod>, { period: string }>({
    permission: "reopen_period", input: ReopenPeriod, resource: (i) => `period:${i.period}`,
    async judge({ period }, { t, port }) {
      if (!port.reopenPeriod) return deny("These books are kept in another system. Open the month again there.");
      if (!(await port.isClosed(t, period))) return deny(`The month ${period} isn't closed.`);
      return { outcome: "REQUIRE_APPROVAL", reasons: ["Opening a signed month again needs the accounting partner. The first report and the first entries stay. (rule 18)"], rules: [], partner: true };
    },
    run: (port, t, key, i, alongside) => port.reopenPeriod!(t, key, i, alongside),
  }),
  attach_document: define<z.infer<typeof AttachDocument>, { documentId: string; seenBefore: boolean }>({
    permission: "attach_document", input: AttachDocument, resource: () => null,
    judge: async (d, { t }) => d.objectKey.startsWith(`company/${t.companyId}/`) ? { outcome: "ALLOW", reasons: [], rules: [] } : deny("The file isn't in this company's folder."),
    run: (port, t, key, d, alongside) => port.attachDocument(t, key, d, alongside),
  }),
  import_bank_lines: define<z.infer<typeof ImportBankLines>, { added: number }>({
    permission: "import_bank_lines", input: ImportBankLines, resource: () => null,
    async judge(i, { t, port }) {
      const named = new Set(i.lines.flatMap((l) => l.account ?? []));
      if (named.size) { const banks = bankCodes(await port.listAccounts(t)), wrong = [...named].find((a) => !banks.includes(a)); if (wrong) return deny(`${wrong} isn't a bank or wallet account of this company.`); }
      return { outcome: "ALLOW", reasons: [], rules: [] };
    }, // a copy of what the bank says, which changes no balance
    run: (port, t, _key, i, alongside) => port.importBankLines(t, i.lines, alongside),
  }),
};
export type OperationName = keyof typeof OPERATIONS;
