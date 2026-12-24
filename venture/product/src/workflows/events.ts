// Events out and in. A change and its event are saved together in the outbox. This sends them on, and the
// consumer accepts each one once. Schedules work through the companies one at a time.
import { safeError } from "../core/log.ts";
import type { Core } from "../core/app.ts";
import type { Db } from "../core/db.ts";
import { requirePaid } from "../billing/plans.ts";
import { AppError } from "../core/errors.ts";
import { connectionOf } from "../platform/connections.ts";
import { hmac, hmacMatches } from "../core/hash.ts";
import { systemTenant } from "../core/tenant.ts";

export interface OutEvent { id: string; companyId: string; topic: string; body: Record<string, unknown>; correlationId: string; at: string }

/** Sends what is waiting. If it dies between sending and marking, the event goes out again, and the consumer drops the copy. */
export async function publishOutbox(db: Db, companyId: string, send: (events: OutEvent[]) => Promise<void>): Promise<number> {
  const rows = await db.tx(companyId, (q) => q("SELECT id, topic, body, correlation_id, created_at FROM outbox WHERE company_id = $1 AND sent_at IS NULL ORDER BY created_at LIMIT 100", [companyId]));
  if (!rows.length) return 0;
  await send(rows.map((r) => ({ id: r.id, companyId, topic: r.topic, body: r.body, correlationId: r.correlation_id, at: r.created_at.toISOString() })));
  await db.tx(companyId, (q) => q("UPDATE outbox SET sent_at = now() WHERE company_id = $1 AND id = ANY($2::uuid[])", [companyId, rows.map((r) => r.id)]));
  return rows.length;
}
const STALE = "10 minutes"; // longer than any of this work takes, so a start this old has died
/** Runs `work` the first time an event arrives, and returns null for every copy of one that finished. A start that
 *  died halfway is taken over later, so `work` can run twice, and everything it calls is safe to repeat. */
export async function acceptOnce<T>(db: Db, companyId: string, source: string, eventId: string, work: () => Promise<T>): Promise<T | null> {
  const [first] = await db.tx(companyId, (q) => q(`INSERT INTO inbox AS i (company_id, source, event_id) VALUES ($1,$2,$3)
    ON CONFLICT (company_id, source, event_id) DO UPDATE SET received_at = now() WHERE i.done_at IS NULL AND i.received_at < now() - interval '${STALE}' RETURNING event_id`, [companyId, source, eventId]));
  if (!first) {
    const [seen] = await db.tx(companyId, (q) => q("SELECT done_at FROM inbox WHERE company_id = $1 AND source = $2 AND event_id = $3", [companyId, source, eventId]));
    if (seen?.done_at) return null;
    throw new AppError("UNAVAILABLE", "This is still being worked on. Send it again later."); // the sender tries again, and finds it done or takes it over
  }
  let done: T;
  try { done = await work(); } catch (error) {
    // The work failed, so let the sender try again. What it calls is itself safe to repeat.
    await db.tx(companyId, (q) => q("DELETE FROM inbox WHERE company_id = $1 AND source = $2 AND event_id = $3", [companyId, source, eventId]));
    throw error;
  }
  await db.tx(companyId, (q) => q("UPDATE inbox SET done_at = now() WHERE company_id = $1 AND source = $2 AND event_id = $3", [companyId, source, eventId]));
  return done;
}
const listed = async (db: Db, from: "company_ids" | "companies_with_work") => (await db.lookup((q) => q<{ id: string }>(`SELECT ${from}() AS id`))).map((r) => r.id);
/** Companies with an event to send or a change that hasn't ended. Nobody else needs a visit every minute. */
export const companiesWithWork = (db: Db) => listed(db, "companies_with_work");
export async function forEachCompany(db: Db, work: (companyId: string) => Promise<unknown>, ids?: string[]) {
  for (const id of ids ?? (await listed(db, "company_ids")))
    try { await work(id); } catch (error) { console.error(JSON.stringify({ event: "schedule.failed", companyId: id, message: safeError(error) })); } // one company's trouble never stops the rest
}
/** Last month, for companies that asked for an automatic close. */
export async function startDueCloses(core: Core, companyId: string, today: Date): Promise<string | null> {
  const [c] = await core.db.tx(companyId, (q) => q("SELECT auto_close FROM companies WHERE company_id = $1", [companyId]));
  if (!c?.auto_close) return null;
  await requirePaid(core.db, companyId, core.baseUrl);
  const period = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  return (await core.startClose(await systemTenant(core.db, companyId, "schedule"), period)).id;
}

// The bank feed (simulated): POST /webhooks/bank/<company> with a timestamp and an HMAC signature.
// Each company has its own secret, kept sealed, so one company's feed can't sign for another.
const MAX_AGE_SECONDS = 300;
export async function signBankEvent(secret: string, timestamp: number, body: string) { return hmac(secret, `${timestamp}.${body}`); }

export async function receiveBankEvent(core: Core, companyId: string, timestamp: string | null, signature: string | null, raw: string): Promise<{ accepted: boolean; added: number }> {
  const secret = (await connectionOf(core, companyId, "bank-feed"))?.secret.secret;
  if (!secret || !timestamp || !signature || !/^\d{10}$/.test(timestamp) || !(await hmacMatches(secret, `${timestamp}.${raw}`, signature))) throw new AppError("UNAUTHENTICATED", "The signature isn't right.");
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) throw new AppError("UNAUTHENTICATED", "This event is too old.");
  const event = JSON.parse(raw) as { id?: unknown; lines?: { date?: string }[] };
  if (typeof event.id !== "string" || !/^[\w.-]{1,80}$/.test(event.id)) throw new AppError("INVALID_INPUT", "The event needs an id.");
  const id = event.id, t = await systemTenant(core.db, companyId, "bank-feed"); // the company is the one that signed, whatever the body says
  const done = await acceptOnce(core.db, companyId, "bank-feed", id, async () => {
    const r = await core.door.command(t, "import_bank_lines", { lines: event.lines }, `bank-feed:${id}`);
    if (r.status !== "committed") throw new AppError("INVALID_INPUT", "message" in r ? r.message : "The lines weren't accepted.");
    for (const period of new Set((event.lines ?? []).map((l) => l.date!.slice(0, 7)))) await core.wakeClose(companyId, period);
    return r.result.added as number;
  });
  return { accepted: done !== null, added: done ?? 0 };
}
