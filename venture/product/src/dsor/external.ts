// The customer's books kept by an outside accounting system. Entries, accounts and the closing date are theirs
// and are read live. Bank lines, receipts and the links between a bank line and an entry stay with us.
import type { Db } from "../core/db.ts";
import { fromUnits, magnitude, normal, toUnits } from "../core/money.ts";
import { sha256 } from "../core/hash.ts";
import type { Tenant } from "../core/tenant.ts";
import { nativeNeon } from "./native-neon.ts";
import { periodRange, PortRefused, type Account, type BankLine, type Entry, type LedgerPort, type Range } from "./port.ts";
import { VENDOR, VendorClient, type VendorSettings } from "./vendor-client.ts";

interface VendorLine { account: string; side: "Debit" | "Credit"; amount: string }
interface VendorEntry { id: string; date: string; memo: string; name: string | null; currency: string; lines: VendorLine[]; attachment: string | null }
interface VendorAccount { number: string; name: string; type: "Asset" | "Liability" | "Equity" | "Income" | "Expense"; detail: string | null }

/** What the outside system does and doesn't do for us, as a DSoR connector declares it. */
export const CAPABILITIES = {
  idempotency_key: true, // it keeps a request ID for each change
  outcome_lookup: true, // and answers "what happened to this request?"
  gaps: ["It takes one currency in each entry.", "It has no bank feed in its API, so bank lines and their matches are kept by us.", "Its closing date closes every month up to it, not one month.", "It doesn't know which accounts only the owner may see, so we decide (see ownerOnly)."],
} as const;

/** For everything read before the one call that changes something: if it fails, nothing was changed, and we are sure. */
const before = <T>(work: Promise<T>) => work.catch((error: Error) => { throw error instanceof PortRefused ? error : new PortRefused(`${error.message} Nothing was changed.`); });
/** The vendor's IDs are its own. Ours are made from them, so the same entry always has the same ID here. */
async function idFor(account: string, vendorId: string): Promise<string> {
  const h = await sha256(`${VENDOR}\n${account}\n${vendorId}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export const externalLedger = (settings: VendorSettings) => (db: Db): LedgerPort => {
  const vendor = new VendorClient(settings, db), ours = nativeNeon(db);
  const accounts = async (t: Tenant): Promise<Account[]> => {
    const { accounts } = await vendor.call<{ accounts: VendorAccount[] }>(t, "/chart");
    const set = new Map((await ours.listAccounts(t)).map((a) => [a.code, a.ownerOnly])); // the owner's choice, kept by us
    return accounts.map((a) => ({ code: a.number, name: a.name, kind: a.type.toLowerCase() as Account["kind"], ownerOnly: set.get(a.number) ?? /payroll|salar|wage/i.test(`${a.name} ${a.detail ?? ""}`) })).sort((a, b) => a.code.localeCompare(b.code));
  };
  const raw = async (t: Tenant, r: Range) => {
    const all: (VendorEntry & { entryId: string })[] = [];
    for (let page = 1; ; page++) {
      const got = await vendor.call<{ account_id: string; entries: VendorEntry[]; more: boolean }>(t, `/journal?from=${r.from}&to=${r.to}&page=${page}`);
      for (const e of got.entries) all.push({ ...e, entryId: await idFor(got.account_id, e.id) });
      if (!got.more) return all;
    }
  };
  const linesOf = (e: VendorEntry) => e.lines.map((l) => ({ account: l.account, amount: l.side === "Debit" ? normal(l.amount) : fromUnits(-toUnits(l.amount)), currency: e.currency }));
  const links = (t: Tenant) => db.tx(t.companyId, (q) => q<{ bank_line_id: string; entry_id: string | null }>("SELECT bank_line_id, entry_id FROM external_matches WHERE company_id = $1", [t.companyId]));
  const closed = async (t: Tenant, period: string) => {
    const { closed_through } = await vendor.call<{ closed_through: string | null }>(t, "/closing-date");
    return closed_through !== null && closed_through >= periodRange(period).to;
  };
  const mustBeOpen = async (t: Tenant, date: string) => { if (await closed(t, date.slice(0, 7))) throw new PortRefused(`The period ${date.slice(0, 7)} is closed.`); };
  /** Takes the bank line for this key before we call the vendor, so two entries can't both claim it. */
  const hold = (t: Tenant, key: string, bankLineId: string) => db.tx(t.companyId, async (q) => {
    const [line] = await q("SELECT 1 FROM bank_lines WHERE company_id = $1 AND id = $2", [t.companyId, bankLineId]);
    if (line) await q("INSERT INTO external_matches (company_id, bank_line_id, match_key) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [t.companyId, bankLineId, key]);
    if (!(await q("SELECT 1 FROM external_matches WHERE company_id = $1 AND bank_line_id = $2 AND match_key = $3", [t.companyId, bankLineId, key])).length) throw new PortRefused("That bank line is already matched, or isn't this company's.");
  });
  const link = (t: Tenant, key: string, entryId: string) => db.tx(t.companyId, (q) => q("UPDATE external_matches SET entry_id = $3 WHERE company_id = $1 AND match_key = $2 AND entry_id IS NULL", [t.companyId, key, entryId]));
  const letGo = (t: Tenant, key: string) => db.tx(t.companyId, (q) => q("DELETE FROM external_matches WHERE company_id = $1 AND match_key = $2 AND entry_id IS NULL", [t.companyId, key]));

  return {
    name: VENDOR, sharesOurTransaction: false,
    listAccounts: accounts,
    listEntries: async (t, r) => {
      const matched = new Map((await links(t)).filter((m) => m.entry_id).map((m) => [m.entry_id!, m.bank_line_id]));
      return (await raw(t, r)).map((e): Entry => ({ id: e.entryId, date: e.date, memo: e.memo, counterparty: e.name, documentId: e.attachment, bankLineId: matched.get(e.entryId) ?? null, lines: linesOf(e) }));
    },
    listBankLines: async (t, r) => {
      const matched = new Map((await links(t)).map((m) => [m.bank_line_id, m.entry_id]));
      return (await ours.listBankLines(t, r)).map((l): BankLine => ({ ...l, entryId: matched.get(l.id) ?? null }));
    },
    pair: async (t, m) => { // their API finds entries by date only, so look a year each way from the bank line
      const [row] = await db.tx(t.companyId, (q) => q<{ date: string }>("SELECT line_date AS date FROM bank_lines WHERE company_id = $1 AND id = $2", [t.companyId, m.bankLineId]));
      if (!row) return null;
      const near = (days: number) => new Date(Date.parse(row.date) + days * 86_400_000).toISOString().slice(0, 10), me = externalLedger(settings)(db);
      const line = (await me.listBankLines(t, { from: row.date, to: row.date })).find((l) => l.id === m.bankLineId), entry = (await me.listEntries(t, { from: near(-366), to: near(366) })).find((e) => e.id === m.entryId);
      return line && entry ? { line, entry } : null;
    },
    balances: async (t, r) => {
      const sums = new Map<string, bigint>();
      for (const e of await raw(t, r)) for (const l of linesOf(e)) sums.set(`${l.account}|${l.currency}`, (sums.get(`${l.account}|${l.currency}`) ?? 0n) + toUnits(l.amount));
      return [...sums].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ account: k.split("|")[0]!, currency: k.split("|")[1]!, amount: fromUnits(v) }));
    },
    isClosed: closed,
    importBankLines: (t, lines) => ours.importBankLines(t, lines),
    attachDocument: (t, key, d) => ours.attachDocument(t, key, d),
    postEntry: async (t, key, e) => {
      const done = await before(vendor.call<{ request: { entry_id?: string } } & { account_id: string } | null>(t, `/requests/${key}`));
      if (done?.request.entry_id) { const entryId = await idFor(done.account_id, done.request.entry_id); await link(t, key, entryId); return { entryId }; }
      await before(mustBeOpen(t, e.date)); // read again now, because an accountant may have changed the books there
      const chart = new Set((await before(accounts(t))).map((a) => a.code)), currencies = new Set(e.lines.map((l) => l.currency));
      if (e.lines.some((l) => !chart.has(l.account))) throw new PortRefused("The entry names an account or document this company doesn't have.");
      if (e.documentId && !(await db.tx(t.companyId, (q) => q("SELECT 1 FROM documents_received WHERE company_id = $1 AND id = $2", [t.companyId, e.documentId]))).length) throw new PortRefused("The entry names an account or document this company doesn't have.");
      if (currencies.size > 1) throw new PortRefused("This accounting system takes one currency in each entry.");
      if (e.lines.reduce((s, l) => s + toUnits(l.amount), 0n) !== 0n) throw new PortRefused("The entry's debits and credits don't balance.");
      if (e.bankLineId) await hold(t, key, e.bankLineId);
      try {
        const made = await vendor.call<{ account_id: string; entry: VendorEntry }>(t, "/journal", { key, body: { date: e.date, memo: e.memo, name: e.counterparty, currency: e.lines[0]!.currency, attachment: e.documentId, lines: e.lines.map((l) => ({ account: l.account, side: toUnits(l.amount) < 0n ? "Credit" : "Debit", amount: fromUnits(magnitude(l.amount)) })) } });
        const entryId = await idFor(made.account_id, made.entry.id);
        await link(t, key, entryId);
        return { entryId };
      } catch (error) { if (error instanceof PortRefused) await letGo(t, key); throw error; } // an unknown outcome keeps its hold until it is settled
    },
    matchBankLine: async (t, key, m) => {
      const [same] = await db.tx(t.companyId, (q) => q("SELECT bank_line_id, entry_id FROM external_matches WHERE company_id = $1 AND match_key = $2", [t.companyId, key]));
      if (same) return { bankLineId: same.bank_line_id, entryId: same.entry_id };
      const wide = { from: "1900-01-01", to: "2999-12-31" }, line = (await ours.listBankLines(t, wide)).find((l) => l.id === m.bankLineId);
      if (!line) throw new PortRefused("That bank line isn't this company's.");
      await mustBeOpen(t, line.date);
      const entry = (await raw(t, wide)).find((e) => e.entryId === m.entryId), assets = new Set((await accounts(t)).filter((a) => a.kind === "asset").map((a) => a.code));
      if (!entry || !linesOf(entry).some((l) => assets.has(l.account) && l.amount === line.amount && l.currency === line.currency)) throw new PortRefused("That entry doesn't show the same money, or already has a bank line.");
      return db.tx(t.companyId, async (q) => {
        if (!(await q("INSERT INTO external_matches (company_id, bank_line_id, entry_id, match_key) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING 1", [t.companyId, m.bankLineId, m.entryId, key])).length) throw new PortRefused("That bank line is already matched, or that entry already has a bank line.");
        return { ...m };
      });
    },
    closePeriod: async (t, key, period) => {
      const done = await before(vendor.call<{ request: { closed_through?: string } } | null>(t, `/requests/${key}`));
      if (done?.request.closed_through) return { period };
      if (await before(closed(t, period))) throw new PortRefused(`The period ${period} is already closed.`);
      await vendor.call(t, "/closing-date", { key, body: { closed_through: periodRange(period).to } });
      return { period };
    },
    /** Asks the vendor about the request itself. Also finishes the link when we died between its answer and ours. */
    findByKey: async (t, key) => {
      const done = await vendor.call<{ account_id: string; request: { entry_id?: string; closed_through?: string } } | null>(t, `/requests/${key}`);
      if (done?.request.entry_id) { const entryId = await idFor(done.account_id, done.request.entry_id); await link(t, key, entryId); return { entryId }; }
      if (done?.request.closed_through) return { period: done.request.closed_through.slice(0, 7) };
      const [match] = await db.tx(t.companyId, (q) => q("SELECT bank_line_id, entry_id FROM external_matches WHERE company_id = $1 AND match_key = $2 AND entry_id IS NOT NULL", [t.companyId, key]));
      if (match) return { bankLineId: match.bank_line_id, entryId: match.entry_id };
      await letGo(t, key);
      return null;
    },
  };
};
