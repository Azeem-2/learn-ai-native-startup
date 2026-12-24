// What happened each week, counted from finished work and usage rows. It counts and never names.
// A company is ACTIVE in a week when a member asked the worker for something. It is ACTIVATED when its first month
// is accepted. Both are Claude's suggestion: your own definitions and targets go in venture/docs/metrics.md, before any user.
import type { Db } from "../core/db.ts";

const WEEK = 7 * 86_400_000;
/** The Monday a date's week starts on, in UTC. */
export const weekOf = (d: Date | string) => { const t = new Date(d), day = (t.getUTCDay() + 6) % 7; return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - day)).toISOString().slice(0, 10); };
export interface CompanyWeeks { joined: string; firstAccepted: string | null; jobs: { week: string; jobs: number; judged: number; untouched: number; costUsd: number }[] }
export async function companyWeeks(db: Db, companyId: string): Promise<CompanyWeeks> {
  return db.tx(companyId, async (q) => {
    const [c] = await q("SELECT created_at FROM companies WHERE company_id = $1", [companyId]), [first] = await q("SELECT min(accepted_at) AS at FROM billable_results WHERE company_id = $1 AND state <> 'credited'", [companyId]);
    // Only work a person asked for counts as use. The programs that run by themselves don't.
    const jobs = await q(`SELECT to_char(date_trunc('week', a.started_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week, count(*)::int AS jobs, count(*) FILTER (WHERE a.outcome IS NOT NULL)::int AS judged,
        count(*) FILTER (WHERE a.outcome = 'accepted')::int AS untouched, coalesce(sum(u.cost), 0)::float AS "costUsd"
      FROM assignments a LEFT JOIN LATERAL (SELECT sum(cost_usd) AS cost FROM usage_rows u WHERE u.company_id = a.company_id AND u.correlation_id = a.correlation_id) u ON true
      WHERE a.company_id = $1 AND a.person NOT LIKE 'system:%' GROUP BY 1 ORDER BY 1`, [companyId]);
    return { joined: weekOf(c!.created_at), firstAccepted: first!.at ? weekOf(first!.at) : null, jobs: jobs as CompanyWeeks["jobs"] };
  });
}
export interface Weekly { week: string; companies: number; active: number; activated: number; jobs: number; costPerJob: number | null; autonomy: { untouched: number; judged: number }; cohorts: { joined: string; companies: number; stayed: (number | null)[] }[] }
export function weekly(all: CompanyWeeks[], week: string): Weekly {
  const here = all.filter((c) => c.joined <= week), now = here.flatMap((c) => c.jobs.filter((j) => j.week === week)), sum = (f: (j: (typeof now)[number]) => number) => now.reduce((s, j) => s + f(j), 0), jobs = sum((j) => j.jobs);
  return {
    week, companies: here.length, active: now.length, activated: here.filter((c) => c.firstAccepted && c.firstAccepted <= week).length, jobs, costPerJob: jobs ? sum((j) => j.costUsd) / jobs : null,
    autonomy: { untouched: sum((j) => j.untouched), judged: sum((j) => j.judged) },
    cohorts: [...new Set(here.map((c) => c.joined))].sort().map((joined) => {
      const group = here.filter((c) => c.joined === joined);
      return { joined, companies: group.length, stayed: [0, 1, 2, 3, 4].map((n) => { const w = new Date(Date.parse(joined) + n * WEEK).toISOString().slice(0, 10); return w > week ? null : group.filter((c) => c.jobs.some((j) => j.week === w)).length; }) };
    }),
  };
}
export function weeklyText(r: Weekly): string {
  const few = r.companies < 20 ? ` That is only ${r.companies} ${r.companies === 1 ? "company" : "companies"}, so read counts, not percentages.` : "";
  return [`Week of ${r.week}`, `${r.active} of ${r.companies} companies active. ${r.activated} activated so far.${few}`, `${r.jobs} jobs${r.costPerJob === null ? "" : `, $${r.costPerJob.toFixed(4)} of model cost each`}.`,
    r.autonomy.judged ? `A person judged ${r.autonomy.judged} of them and left ${r.autonomy.untouched} as they were.` : "Nobody has judged a job yet, so there is no autonomy rate.",
    ...r.cohorts.map((c) => `Joined ${c.joined}: ${c.companies} | active in weeks 0 to 4: ${c.stayed.map((n) => n ?? "-").join(" ")}`)].join("\n");
}
