// What runs for each company every day and every week.
import { safeError } from "../core/log.ts";
import { chargeResults } from "../billing/billing.ts";
import type { Core } from "../core/app.ts";
import { emptyQuarantine } from "../files/accept.ts";
import { dreamStop, judgeCanary, RULES } from "../learning/learning.ts";
import { weekOfReads } from "../mcp/reads.ts";
import { deleteExpired, makeAccessReview } from "./keep.ts";

const IDLE_DAYS = 30; // the founder chose to keep chat messages as short as possible (docs/personal-data-flows.md). A month covers one close
export type Forget = (userId: string, before: number) => Promise<boolean>;
/** Chats that nobody used for a while are forgotten. The database says whom to ask, and the conversation itself checks again. */
export async function forgetIdle(core: Core, companyId: string, now: Date, forget: Forget): Promise<number> {
  const people = await core.db.tx(companyId, (q) => q(`SELECT person FROM assignments WHERE company_id = $1 AND activity = 'conversation' GROUP BY person
    HAVING max(started_at) < $2::timestamptz - make_interval(days => $3) AND max(started_at) > $2::timestamptz - make_interval(days => $3 * 3)`, [companyId, now.toISOString(), IDLE_DAYS]));
  let n = 0;
  for (const p of people) if (await forget(String(p.person), now.getTime() - IDLE_DAYS * 86_400_000)) n++;
  return n;
}

/** Every part runs, even when another one fails. The next day tries again. */
export async function daily(core: Core, companyId: string, now: Date, email: (to: string, subject: string, text: string) => Promise<void>, forget: Forget = async () => false): Promise<void> {
  const parts: Record<string, () => Promise<unknown>> = {
    retention: () => deleteExpired(core.db, companyId),
    quarantine: async () => { const files = await emptyQuarantine(core.files, companyId, now); return files ? { files } : null; },
    chats: async () => { const forgotten = await forgetIdle(core, companyId, now, forget); return forgotten ? { forgotten } : null; },
    charging: () => chargeResults(core, companyId), // anything the event missed
    canary: () => judgeCanary(core, companyId),
    "app-reads": async () => { const w = await weekOfReads(core, companyId); for (const to of w?.owners ?? []) await email(to, "What AI apps read in your books this week", w!.text); },
    "access-review": async () => {
      const month = now.toISOString().slice(0, 7);
      for (const o of await makeAccessReview(core, companyId, month)) await email(o.email, "Who can use your books in Ledger Desk?", `Once a month we ask you to check who has access. Sign in and confirm the list: ${core.baseUrl}/settings`);
    },
  };
  for (const [name, run] of Object.entries(parts))
    try { const done = await run(); if (done && Object.keys(done).length) console.log(JSON.stringify({ event: "daily.done", part: name, companyId, done })); } catch (error) { console.error(JSON.stringify({ event: "daily.failed", part: name, companyId, message: safeError(error) })); }
}
/** Whether this company has enough new reviewed work, and budget left, to learn from this week. */
export async function weekly(core: Core, companyId: string): Promise<boolean> {
  const [r] = await core.db.tx(companyId, (q) => q("SELECT count(*)::int AS n FROM experience WHERE company_id = $1 AND verdict IN ('corrected','rejected') AND source = 'person' AND at > now() - make_interval(days => $2)", [companyId, RULES.lookBackDays]));
  if (r!.n < RULES.minEvidence) return false;
  const stop = await dreamStop(core, companyId);
  if (stop) console.log(JSON.stringify({ event: "dream.stopped", companyId, why: stop }));
  return !stop;
}
/** The ISO week, such as 2026-W50. */
export function week(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7)).padStart(2, "0")}`;
}
