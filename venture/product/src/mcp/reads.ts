// How often each person's AI app reads the books. A count for each day, and never what was read. Owners see it in the
// settings and get it by email once a week. Writes and requests for approval are told at once, where they happen.
import type { Query } from "../core/db.ts";
import type { Core } from "../core/app.ts";
import type { Tenant } from "../core/tenant.ts";

export const countRead = (core: Core, t: Tenant) => core.db.tx(t.companyId, (q) => q("INSERT INTO app_reads (company_id, user_id) VALUES ($1,$2) ON CONFLICT (company_id, user_id, day) DO UPDATE SET reads = app_reads.reads + 1", [t.companyId, t.userId]));
export interface AppReads { name: string; reads: number; last: string }
export const appReads = (q: Query, companyId: string, days: number) => q<AppReads & Record<string, unknown>>(`SELECT coalesce(m.name, 'Someone who has left') AS name, sum(r.reads)::int AS reads, to_char(max(r.day), 'YYYY-MM-DD') AS last
  FROM app_reads r LEFT JOIN member_contacts m ON m.company_id = r.company_id AND m.user_id = r.user_id WHERE r.company_id = $1 AND r.day > current_date - $2::int GROUP BY r.user_id, m.name ORDER BY 2 DESC`, [companyId, days]);

/** The week's finished days, once. Null when nothing was read, or it was already told. */
export async function weekOfReads(core: Core, companyId: string): Promise<{ text: string; owners: string[] } | null> {
  return core.db.tx(companyId, async (q) => {
    const rows = await q(`UPDATE app_reads SET told_at = now() WHERE company_id = $1 AND told_at IS NULL AND day < current_date AND NOT EXISTS (SELECT 1 FROM app_reads x WHERE x.company_id = $1 AND x.told_at > now() - interval '6 days 12 hours')
      RETURNING user_id, reads, (SELECT name FROM member_contacts m WHERE m.company_id = app_reads.company_id AND m.user_id = app_reads.user_id) AS name`, [companyId]);
    if (!rows.length) return null;
    const sums = new Map<string, number>();
    for (const r of rows) sums.set(r.name ?? "Someone who has left", (sums.get(r.name ?? "Someone who has left") ?? 0) + r.reads);
    const owners = await q("SELECT email FROM member_contacts WHERE company_id = $1 AND role = 'owner'", [companyId]);
    return { owners: owners.map((o) => o.email as string), text: `This is how often the AI apps of people in your company looked something up in your books since the last summary:\n\n${[...sums].sort((a, b) => b[1] - a[1]).map(([name, n]) => `- ${name}: ${n} times`).join("\n")}\n\nDon't expect one of these? Sign in, change who may connect an app, or remove the person: ${core.baseUrl}/settings` };
  });
}
