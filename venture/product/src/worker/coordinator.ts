// One coordinator for each worker: its daily budget, its locks and its stop switch.
// The stop switch holds back new work. A step that is already running finishes.
import { DurableObject } from "cloudflare:workers";

export const ALL = "*"; // the stop switch for every company

export class Coordinator extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS stops (company TEXT PRIMARY KEY, reason TEXT NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS spend (company TEXT, day TEXT, usd REAL NOT NULL, PRIMARY KEY (company, day));
      CREATE TABLE IF NOT EXISTS counted (key TEXT PRIMARY KEY, day TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS counted_day ON counted (day);
      CREATE TABLE IF NOT EXISTS life (id INTEGER PRIMARY KEY, state TEXT NOT NULL, reason TEXT NOT NULL, by TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS rates (key TEXT, minute INTEGER, n INTEGER NOT NULL, PRIMARY KEY (key, minute));
      CREATE TABLE IF NOT EXISTS locks (name TEXT PRIMARY KEY, holder TEXT NOT NULL, until INTEGER NOT NULL);`);
  }
  private one(sql: string, ...args: (string | number)[]) { return this.ctx.storage.sql.exec(sql, ...args).toArray()[0]; }
  private day() { return new Date().toISOString().slice(0, 10); }

  stop(company: string, reason: string, by: string) { this.ctx.storage.sql.exec("INSERT OR REPLACE INTO stops VALUES (?,?,?,?)", company, reason, by, Date.now()); }
  resume(company: string) { this.ctx.storage.sql.exec("DELETE FROM stops WHERE company = ?", company); }
  /** Suspends, resumes or retires the worker itself. Every change is kept. A retired worker never comes back. */
  setLife(state: "active" | "suspended" | "retired", reason: string, by: string): void {
    if (this.life() === "retired") throw new Error("This worker is retired. Make a new one.");
    this.ctx.storage.sql.exec("INSERT INTO life (state, reason, by, at) VALUES (?,?,?,?)", state, reason, by, Date.now());
  }
  life(): string { return (this.one("SELECT state FROM life ORDER BY id DESC LIMIT 1")?.state as string | undefined) ?? "active"; }
  /** Counts one request, and says how long to wait when this minute is full. Null means go on. */
  take(key: string, perMinute: number): number | null {
    const now = Date.now(), minute = Math.floor(now / 60_000);
    const n = Number(this.one("INSERT INTO rates VALUES (?,?,1) ON CONFLICT (key, minute) DO UPDATE SET n = n + 1 RETURNING n", key, minute)!.n);
    this.ctx.storage.sql.exec("DELETE FROM rates WHERE minute < ?", minute - 1);
    return n > perMinute ? Math.ceil(((minute + 1) * 60_000 - now) / 1000) : null;
  }
  /** Why new work is held back, or null. */
  stopped(company: string): string | null {
    const life = this.life();
    if (life !== "active") return `This worker is ${life}.`;
    const row = this.one("SELECT reason FROM stops WHERE company IN (?, ?) ORDER BY company = ? DESC", ALL, company, ALL);
    return row ? `Work is stopped: ${row.reason}` : null;
  }
  /** Whether a new piece of work may start: not stopped, and inside today's budget for this company. */
  admit(company: string, dailyBudgetUsd: number): string | null {
    const spent = Number(this.one("SELECT usd FROM spend WHERE company = ? AND day = ?", company, this.day())?.usd ?? 0);
    return this.stopped(company) ?? (spent >= dailyBudgetUsd ? "Today's limit for this company is used up. It starts again at midnight UTC." : null);
  }
  /** Counts each piece of work once, however often it reports. */
  spend(company: string, key: string, usd: number) {
    if (this.one("INSERT OR IGNORE INTO counted VALUES (?,?) RETURNING key", key, this.day()))
      this.ctx.storage.sql.exec("INSERT INTO spend VALUES (?,?,?) ON CONFLICT (company, day) DO UPDATE SET usd = usd + excluded.usd", company, this.day(), usd);
    this.ctx.storage.sql.exec("DELETE FROM counted WHERE day < date('now','-7 days')");
  }
  /** Takes a lock for a limited time. The same holder can take it again. */
  lock(name: string, holder: string, ms: number): boolean {
    this.ctx.storage.sql.exec("DELETE FROM locks WHERE until < ?", Date.now());
    const row = this.one("INSERT INTO locks VALUES (?,?,?) ON CONFLICT (name) DO UPDATE SET holder = excluded.holder, until = excluded.until WHERE locks.until < ? OR locks.holder = excluded.holder RETURNING holder", name, holder, Date.now() + ms, Date.now());
    return row?.holder === holder;
  }
  /** For deletion: forgets one company. */
  forget(company: string) { for (const sql of ["DELETE FROM stops WHERE company = ?", "DELETE FROM spend WHERE company = ?", "DELETE FROM counted WHERE instr(key, ?) > 0"]) this.ctx.storage.sql.exec(sql, company); }
  unlock(name: string, holder: string) { this.ctx.storage.sql.exec("DELETE FROM locks WHERE name = ? AND holder = ?", name, holder); }
}
