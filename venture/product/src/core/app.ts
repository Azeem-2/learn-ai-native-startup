// The product core, put together once and used by both faces and by every Workflow, queue and schedule.
import type { Rules } from "../ksor/rules.ts";
import { Door, type DoorSettings } from "../dsor/door.ts";
import type { LedgerPort } from "../dsor/port.ts";
import type { Payments } from "../billing/payments.ts";
import type { Privacy } from "../privacy/privacy.ts";
import type { Embed } from "../search/search.ts";
import type { Scan } from "../files/accept.ts";
import type { Keys } from "./hash.ts";
import type { Db } from "./db.ts";
import type { Tenant } from "./tenant.ts";

/** Receipts and reports. Keys always start with company/<id>/, and callers go through companyKey. */
export interface Files {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<{ body: Uint8Array; contentType: string } | null>;
  delete(keys: string[]): Promise<void>;
  list(prefix: string): Promise<string[]>;
}
export const companyKey = (t: { companyId: string }, path: string) => {
  if (!/^[\w./-]{1,200}$/.test(path) || path.includes("..")) throw new Error("Not a safe file name.");
  return `company/${t.companyId}/${path}`;
};
export interface Passage { document: string; version: string; title: string; text: string; score: number }
/** A half-finished review, kept for one person in one company. */
export interface Draft { [questionId: string]: { account: string | null; note: string } }
export interface Drafts {
  get(t: Tenant, period: string): Promise<Draft>;
  put(t: Tenant, period: string, draft: Draft): Promise<void>;
}
/** Where a close's run stands. `end` says how it finished, when it has. */
export interface CloseRun { status: "running" | "complete" | "errored" | "terminated"; end: string | null }
export interface Core {
  db: Db; rules: Rules; door: Door; files: Files;
  /** Where people reach us, for approval links. */
  baseUrl: string;
  /** Signs links and confirmations, and seals what is kept. */
  keys: Keys;
  /** Starts the month's close, or returns the one already running. */
  startClose(t: Tenant, period: string): Promise<{ id: string; started: boolean }>;
  closeRun(companyId: string, period: string): Promise<CloseRun | null>;
  cancelClose(companyId: string, period: string): Promise<void>;
  drafts: Drafts;
  /** Tells a waiting close that something changed. */
  wakeClose(companyId: string, period: string): Promise<void>;
  /** Starts reading one of the company's documents into its search. Starting it twice is safe. */
  startIngest(companyId: string, documentId: string): Promise<void>;
  /** Why a worker may not take work for this company now, or null. */
  workerStopped(worker: string, companyId: string): Promise<string | null>;
  /** Counts one request, and gives the seconds to wait when the minute is full. */
  takeRate(key: string, perMinute: number): Promise<number | null>;
  /** The virus scanner, or null when none is set up. Then no file is accepted. */
  scan: Scan | null;
  embed: Embed; privacy: Privacy;
  /** Null until payments are set up. */
  payments: Payments | null;
  /** Approved rules that answer a question, or none. */
  searchRules(t: Tenant, question: string): Promise<Passage[]>;
}
export type CoreSettings = Omit<Core, "door"> & { adapters: Record<string, (db: Db) => LedgerPort> } & Pick<DoorSettings, "stopped" | "approvalHours">;
export function createCore({ adapters, stopped, approvalHours, ...rest }: CoreSettings): Core {
  return { ...rest, door: new Door({ db: rest.db, rules: rest.rules, adapters, ...(stopped ? { stopped } : {}), ...(approvalHours ? { approvalHours } : {}) }) };
}
