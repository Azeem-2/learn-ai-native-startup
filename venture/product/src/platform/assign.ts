// The assignment router. Each piece of work goes to one worker, for one company, with one correlation ID, and
// its usage is charged to both. A suspended or retired worker takes none.
import type { Db } from "../core/db.ts";
import { AppError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import type { Tenant } from "../core/tenant.ts";
import type { Activity, DataClass } from "../router/models.ts";
import { WORKERS, type WorkerName } from "./registry.ts";

export interface Assignment { id: string; companyId: string; worker: WorkerName; workerVersion: string; correlationId: string; release: number | null }
export interface Desk { db: Db; stopped(worker: string, companyId: string): Promise<string | null> }

export async function assign(desk: Desk, t: Tenant, x: { id: string; activity: Activity; data: DataClass }): Promise<Assignment> {
  const worker = (Object.keys(WORKERS) as WorkerName[]).find((w) => (WORKERS[w].activities as readonly string[]).includes(x.activity));
  if (!worker) throw new AppError("NOT_FOUND", "No worker does this.");
  if (!(WORKERS[worker].data as readonly string[]).includes(x.data)) throw new AppError("FORBIDDEN", `${worker} may not see ${x.data} data.`);
  const stopped = await desk.stopped(worker, t.companyId);
  if (stopped) throw new AppError("STOPPED", stopped);
  // Which set of lessons it works with: usually the current release, and a few pieces of work try the canary.
  const part = parseInt((await sha256(`${t.companyId}:${x.id}`)).slice(0, 8), 16) / 0x1_0000_0000;
  const [row] = await desk.db.tx(t.companyId, async (q) => {
    const rows = await q("SELECT r.version, r.state, c.canary_share::float AS share FROM releases r JOIN companies c USING (company_id) WHERE r.company_id = $1 AND r.state IN ('current','canary')", [t.companyId]);
    const canary = rows.find((r) => r.state === "canary" && part < r.share), chosen = canary ?? rows.find((r) => r.state === "current");
    await q("INSERT INTO assignments (company_id, id, worker, worker_version, activity, person, correlation_id, release_version, is_canary) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING",
      [t.companyId, x.id, worker, WORKERS[worker].version, x.activity, t.userId, crypto.randomUUID(), chosen?.version ?? null, Boolean(canary)]);
    return q("SELECT worker_version, correlation_id, release_version FROM assignments WHERE company_id = $1 AND id = $2", [t.companyId, x.id]);
  });
  return { id: x.id, companyId: t.companyId, worker, workerVersion: row!.worker_version, correlationId: row!.correlation_id, release: row!.release_version };
}
/** Marks it finished. `null` means nobody has judged the result yet. */
export async function finish(db: Db, companyId: string, id: string, outcome: "accepted" | "corrected" | "rejected" | "failed" | null): Promise<void> {
  await db.tx(companyId, (q) => q("UPDATE assignments SET finished_at = coalesce(finished_at, now()), outcome = coalesce(outcome, $3) WHERE company_id = $1 AND id = $2", [companyId, id, outcome]));
}
/** A person judged something this work led to. The correlation ID says which work it was. */
export async function judged(db: Db, companyId: string, correlationId: string, outcome: "accepted" | "corrected" | "rejected"): Promise<void> {
  await db.tx(companyId, (q) => q("UPDATE assignments SET outcome = $3 WHERE company_id = $1 AND correlation_id = $2 AND (outcome IS NULL OR outcome = 'accepted')", [companyId, correlationId, outcome]));
}

/** About four characters to a token: close enough to keep inside a budget, and never used for a bill. */
export const tokensOf = (text: string) => Math.ceil(text.length / 4);
export interface Part { name: string; text: string; must?: boolean }
/** Chooses what one piece of work loads, in order of use, until the budget is full. A part that must be there is never cut. */
export function planContext(parts: Part[], budget: number): { parts: Part[]; tokens: number; left_out: string[] } {
  const must = parts.filter((p) => p.must).reduce((n, p) => n + tokensOf(p.text), 0);
  if (must > budget) throw new AppError("INVALID_INPUT", "The parts this work can't do without are over its budget.");
  let room = budget - must;
  const kept = parts.filter((p) => { if (p.must) return true; const n = tokensOf(p.text); if (n > room) return false; room -= n; return true; });
  return { parts: kept, tokens: budget - room, left_out: parts.filter((p) => !kept.includes(p)).map((p) => p.name) };
}
