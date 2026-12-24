// What Ledger Desk needs from a customer's books, whoever keeps them. Each adapter does this once.
// Every call carries the verified tenant, so an adapter can only reach the signed-in company.
import type { Query } from "../core/db.ts";
import type { Tenant } from "../core/tenant.ts";

export interface Account { code: string; name: string; kind: "asset" | "liability" | "equity" | "income" | "expense"; ownerOnly: boolean; /** It has its own statement. */ bank?: boolean }
export interface Line { account: string; amount: string; currency: string } // a debit is positive, a credit negative
export interface NewEntry { date: string; memo: string; counterparty: string | null; lines: Line[]; documentId: string | null; bankLineId: string | null }
export interface Entry extends NewEntry { id: string }
export interface BankLine { id: string; sourceId: string; date: string; description: string; amount: string; currency: string; reference: string | null; entryId: string | null; /** Whose statement it was on. Null: the company's only bank account. */ account?: string | null }
export type NewBankLine = Omit<BankLine, "id" | "entryId">;
export interface NewDocument { objectKey: string; sha256: string; contentType: string }
export interface Match { bankLineId: string; entryId: string }
export interface Reopening { period: string; reason: string; evidenceRef: string }
export interface Range { from: string; to: string } // both days included
export interface Balance { account: string; currency: string; amount: string }

/** Work the door needs done in the same transaction as the change, when the adapter's store is ours too. */
export type Alongside<T> = (q: Query, result: T) => Promise<void>;

export interface LedgerPort {
  readonly name: string;
  /** True when the books share a database with our own records, so a change and its evidence commit together. */
  readonly sharesOurTransaction: boolean;
  listAccounts(t: Tenant): Promise<Account[]>;
  listEntries(t: Tenant, range: Range): Promise<Entry[]>;
  listBankLines(t: Tenant, range: Range): Promise<BankLine[]>;
  /** One bank line and one entry, for a match. Null when either isn't this company's. */
  pair(t: Tenant, match: Match): Promise<{ line: BankLine; entry: Entry } | null>;
  balances(t: Tenant, range: Range): Promise<Balance[]>;
  isClosed(t: Tenant, period: string): Promise<boolean>;
  /** Adds bank lines, and skips any whose bank ID is already there. Returns how many were new. */
  importBankLines(t: Tenant, lines: NewBankLine[], alongside?: Alongside<{ added: number }>): Promise<{ added: number }>;
  /** Posts one balanced entry. The same key always gives the same entry. */
  postEntry(t: Tenant, key: string, entry: NewEntry, alongside?: Alongside<{ entryId: string }>): Promise<{ entryId: string }>;
  /** Links a bank line to an entry already in the books, when both show the same money. */
  matchBankLine(t: Tenant, key: string, match: Match, alongside?: Alongside<Match>): Promise<Match>;
  /** Answers "did the work with this key happen?", for reconciliation. */
  findByKey(t: Tenant, key: string): Promise<Record<string, unknown> | null>;
  /** The same file for the same company is one document. */
  attachDocument(t: Tenant, key: string, document: NewDocument, alongside?: Alongside<{ documentId: string; seenBefore: boolean }>): Promise<{ documentId: string; seenBefore: boolean }>;
  closePeriod(t: Tenant, key: string, period: string, alongside?: Alongside<{ period: string }>): Promise<{ period: string }>;
  /** Opens a closed month again and keeps its first closing on record. Books that can't do this leave it out. */
  reopenPeriod?(t: Tenant, key: string, x: Reopening, alongside?: Alongside<{ period: string }>): Promise<{ period: string }>;
}
/** The accounts with a statement of their own. Books that don't say which have one bank account: the first asset. */
export const bankCodes = (accounts: Account[]): string[] => { const marked = accounts.filter((a) => a.bank).map((a) => a.code), first = accounts.find((a) => a.kind === "asset")?.code; return marked.length ? marked : first ? [first] : []; };
/** The account one bank line belongs to. */
export const bankOf = (accounts: Account[], line?: Pick<BankLine, "account">): string | undefined => line?.account ?? bankCodes(accounts)[0];

/** The adapter can't tell whether the change happened. Never treat this as a failure. */
export class OutcomeUnknown extends Error { override name = "OutcomeUnknown"; }
/** The adapter is sure nothing changed. */
export class PortRefused extends Error { override name = "PortRefused"; }

export function periodRange(period: string): Range {
  const [year, month] = period.split("-").map(Number) as [number, number];
  return { from: `${period}-01`, to: `${period}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}` };
}
