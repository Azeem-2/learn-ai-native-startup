// The books in memory, for tests. It keeps each company's books in its own box and shares no
// transaction with our records, as an outside system wouldn't.
import { fromUnits, normal, toUnits } from "../core/money.ts";
import type { Tenant } from "../core/tenant.ts";
import { OutcomeUnknown, PortRefused, type Account, type BankLine, type Entry, type LedgerPort, type Match, type Range, type Reopening } from "./port.ts";

interface Books { accounts: Account[]; entries: Entry[]; bank: BankLine[]; documents: Map<string, string>; closed: Map<string, string>; keys: Map<string, Record<string, unknown>> }
const inside = (r: Range) => (x: { date: string }) => x.date >= r.from && x.date <= r.to;

export class FakeLedger implements LedgerPort {
  readonly name: string = "fake";
  readonly sharesOurTransaction = false;
  /** "before" loses the request, "after" does the work and then loses the reply. */
  failNext: "before" | "after" | null = null;
  private readonly companies = new Map<string, Books>();
  private readonly seed: Account[];
  constructor(accounts: Account[]) { this.seed = accounts; }

  protected books(t: Tenant): Books {
    let b = this.companies.get(t.companyId);
    if (!b) this.companies.set(t.companyId, (b = { accounts: this.seed, entries: [], bank: [], documents: new Map(), closed: new Map(), keys: new Map() }));
    return b;
  }
  private change<T extends Record<string, unknown>>(t: Tenant, key: string, work: (b: Books) => T): T {
    const b = this.books(t);
    const before = b.keys.get(key);
    if (before) return before as T;
    const fail = this.failNext; this.failNext = null;
    if (fail === "before") throw new OutcomeUnknown("The connection was lost.");
    const result = work(b);
    b.keys.set(key, result);
    if (fail === "after") throw new OutcomeUnknown("The connection was lost.");
    return result;
  }
  async listAccounts(t: Tenant) { return structuredClone(this.books(t).accounts); }
  async listEntries(t: Tenant, r: Range) { return structuredClone(this.books(t).entries.filter(inside(r))); }
  async pair(t: Tenant, m: Match) { const b = this.books(t), line = b.bank.find((l) => l.id === m.bankLineId), entry = b.entries.find((e) => e.id === m.entryId); return line && entry ? structuredClone({ line, entry }) : null; }
  async listBankLines(t: Tenant, r: Range) { return structuredClone(this.books(t).bank.filter(inside(r)).sort((a, b) => a.date.localeCompare(b.date) || a.sourceId.localeCompare(b.sourceId))); }
  async balances(t: Tenant, r: Range) {
    const sums = new Map<string, bigint>();
    for (const e of this.books(t).entries.filter(inside(r))) for (const l of e.lines) sums.set(`${l.account}|${l.currency}`, (sums.get(`${l.account}|${l.currency}`) ?? 0n) + toUnits(l.amount));
    return [...sums].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ account: k.split("|")[0]!, currency: k.split("|")[1]!, amount: fromUnits(v) }));
  }
  async isClosed(t: Tenant, period: string) { return this.books(t).closed.has(period); }
  async findByKey(t: Tenant, key: string) { return this.books(t).keys.get(key) ?? null; }
  async importBankLines(t: Tenant, lines: Parameters<LedgerPort["importBankLines"]>[1]) {
    const b = this.books(t);
    const fresh = lines.filter((l, i) => !b.bank.some((x) => x.sourceId === l.sourceId) && lines.findIndex((x) => x.sourceId === l.sourceId) === i);
    const shut = fresh.find((l) => b.closed.has(l.date.slice(0, 7)));
    if (shut) throw new PortRefused(`The period ${shut.date.slice(0, 7)} is closed.`);
    b.bank.push(...fresh.map((l) => ({ ...l, amount: normal(l.amount), id: crypto.randomUUID(), entryId: null })));
    return { added: fresh.length };
  }
  async postEntry(t: Tenant, key: string, e: Parameters<LedgerPort["postEntry"]>[2]) {
    return this.change(t, key, (b) => {
      if (b.closed.has(e.date.slice(0, 7))) throw new PortRefused(`The period ${e.date.slice(0, 7)} is closed.`);
      const sums = new Map<string, bigint>();
      for (const l of e.lines) {
        if (!b.accounts.some((a) => a.code === l.account)) throw new PortRefused("The entry names an account or document this company doesn't have.");
        sums.set(l.currency, (sums.get(l.currency) ?? 0n) + toUnits(l.amount));
      }
      if ([...sums.values()].some((v) => v !== 0n)) throw new PortRefused("The entry's debits and credits don't balance.");
      if (e.documentId && ![...b.documents.values()].includes(e.documentId)) throw new PortRefused("The entry names an account or document this company doesn't have.");
      const bank = e.bankLineId ? b.bank.find((l) => l.id === e.bankLineId) : undefined;
      if (e.bankLineId && (!bank || bank.entryId)) throw new PortRefused("That bank line is already matched, or isn't this company's.");
      const id = crypto.randomUUID();
      b.entries.push({ ...structuredClone(e), id, lines: e.lines.map((l) => ({ ...l, amount: normal(l.amount) })) });
      if (bank) bank.entryId = id;
      return { entryId: id };
    });
  }
  async matchBankLine(t: Tenant, key: string, m: Match) {
    return this.change(t, key, (b) => {
      const line = b.bank.find((l) => l.id === m.bankLineId), entry = b.entries.find((e) => e.id === m.entryId);
      if (!line) throw new PortRefused("That bank line isn't this company's.");
      if (line.entryId) throw new PortRefused("That bank line is already matched.");
      if (b.closed.has(line.date.slice(0, 7))) throw new PortRefused(`The period ${line.date.slice(0, 7)} is closed.`);
      const assets = new Set(b.accounts.filter((a) => a.kind === "asset").map((a) => a.code));
      if (!entry?.lines.some((l) => assets.has(l.account) && l.amount === line.amount && l.currency === line.currency) || b.bank.some((l) => l.entryId === m.entryId))
        throw new PortRefused("That entry doesn't show the same money, or already has a bank line.");
      line.entryId = m.entryId;
      return { ...m };
    });
  }
  async attachDocument(t: Tenant, _key: string, d: { sha256: string }) {
    const b = this.books(t);
    const seenBefore = b.documents.has(d.sha256);
    if (!seenBefore) b.documents.set(d.sha256, crypto.randomUUID());
    return { documentId: b.documents.get(d.sha256)!, seenBefore };
  }
  async closePeriod(t: Tenant, key: string, period: string) {
    return this.change(t, key, (b) => {
      if (b.closed.has(period)) throw new PortRefused(`The period ${period} is already closed.`);
      if (b.bank.some((l) => !l.entryId && l.date.startsWith(period))) throw new PortRefused(`A bank line of ${period} has no entry yet.`);
      b.closed.set(period, key);
      return { period };
    });
  }
  async reopenPeriod(t: Tenant, key: string, x: Reopening) {
    return this.change(t, key, (b) => {
      if (!b.closed.delete(x.period)) throw new PortRefused(`The period ${x.period} isn't closed.`);
      return { period: x.period };
    });
  }
}
