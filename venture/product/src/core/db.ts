// The only file that opens a database connection. Every query runs in a transaction, as app_worker,
// with the company set for that transaction only.
import { safeError } from "./log.ts";
import { Client, escapeLiteral, types } from "pg";

types.setTypeParser(types.builtins.DATE, (v) => v); // a date stays yyyy-mm-dd, with no time zone

export type Row = Record<string, any>;
export type Query = <T extends Row = Row>(text: string, params?: unknown[]) => Promise<T[]>;

export interface Db {
  /** Runs `work` in one transaction that can only see this company's rows. */
  tx<T>(companyId: string, work: (q: Query) => Promise<T>): Promise<T>;
  /** No company is set, so every walled table looks empty. Only the lookup functions work here. */
  lookup<T>(work: (q: Query) => Promise<T>): Promise<T>;
  /** For erasure and the retention job only: the same wall, in the one role that may delete. */
  erase<T>(companyId: string, work: (q: Query) => Promise<T>): Promise<T>;
}

const KEEP_MS = 1000, KEEP = 3;

/** Open one for each request or step, never one for the whole Worker. Its transactions then share a connection, since
 *  opening one takes several trips to the database and an approval runs 17 transactions. The company and the role are
 *  set for one transaction only, so a connection carries neither to the next. One we can't clean is closed. */
export function openDb(url: string): Db {
  const spare: { client: Client; drop: () => void; timer: ReturnType<typeof setTimeout> }[] = [];
  const open = async () => {
    const client = new Client({ connectionString: url, connectionTimeoutMillis: 10_000, query_timeout: 130_000 });
    let closing = false;
    const drop = () => { closing = true; const i = spare.findIndex((s) => s.client === client); if (i >= 0) clearTimeout(spare.splice(i, 1)[0]!.timer); void client.end().catch(() => undefined); };
    // Closing the socket ends a read that is still waiting, and pg reports that as an error.
    client.on("error", (error) => { if (!closing) { console.error(JSON.stringify({ event: "db.connection_error", message: safeError(error) })); drop(); } });
    await client.connect();
    return { client, drop };
  };
  // The transaction, its role and its company start in one message, because each trip to the database is a wait.
  const begin = async (companyId: string, role: string) => {
    const start = `BEGIN; SET LOCAL ROLE ${role}; SELECT set_config('app.company_id', ${escapeLiteral(companyId)}, true), set_config('statement_timeout', '${role === "data_eraser" ? "120s" : "15s"}', true), set_config('idle_in_transaction_session_timeout', '30s', true)`;
    const kept = spare.pop();
    if (kept) {
      clearTimeout(kept.timer);
      // The server may have closed it meanwhile. Nothing has run yet, so a new one is safe.
      try { await kept.client.query(start); return kept; } catch { kept.drop(); }
    }
    const made = await open();
    try { await made.client.query(start); return made; } catch (error) { made.drop(); throw error; }
  };
  const run = async <T>(companyId: string, work: (q: Query) => Promise<T>, role: "app_worker" | "data_eraser" = "app_worker"): Promise<T> => {
    const { client, drop } = await begin(companyId, role);
    const q: Query = async (text, params) => (await client.query(text, params)).rows;
    let clean = false;
    try {
      const result = await work(q);
      await q("COMMIT");
      clean = true;
      return result;
    } catch (error) {
      await q("ROLLBACK").then(() => { clean = true; }, () => undefined);
      throw error;
    } finally {
      if (clean && spare.length < KEEP) { const timer = setTimeout(drop, KEEP_MS); (timer as { unref?: () => void }).unref?.(); spare.push({ client, drop, timer }); } else drop();
    }
  };
  return {
    tx: (companyId, work) => {
      if (!companyId) throw new Error("A company is required.");
      return run(companyId, work);
    },
    lookup: (work) => run("", work),
    erase: (companyId, work) => {
      if (!companyId) throw new Error("A company is required.");
      return run(companyId, work, "data_eraser");
    },
  };
}
