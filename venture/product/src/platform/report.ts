// The weekly routing report for one company: calls and cost by worker, model, activity and data class, and
// every fallback with its reason. The operator adds up companies without reading what they said.
import type { Db } from "../core/db.ts";

export interface RoutingRow { worker: string; model: string | null; activity: string; data_class: string | null; calls: number; tokens_in: number; tokens_out: number; cost_usd: string }
export interface RoutingReport { from: string; to: string; rows: RoutingRow[]; fallbacks: { model: string; instead_of: string; why: string; calls: number }[] }
export async function routingReport(db: Db, companyId: string, from: string, to: string): Promise<RoutingReport> {
  return db.tx(companyId, async (q) => ({
    from, to,
    rows: await q<RoutingRow>(`SELECT worker, model, kind AS activity, data_class, count(*)::int AS calls, sum(tokens_in)::int AS tokens_in, sum(tokens_out)::int AS tokens_out, sum(cost_usd)::text AS cost_usd
      FROM usage_rows WHERE company_id = $1 AND at >= $2 AND at < $3 GROUP BY 1,2,3,4 ORDER BY sum(cost_usd) DESC, 1, 2, 3`, [companyId, from, to]),
    fallbacks: await q("SELECT model, fallback_from AS instead_of, fallback_reason AS why, count(*)::int AS calls FROM usage_rows WHERE company_id = $1 AND at >= $2 AND at < $3 AND fallback_from IS NOT NULL GROUP BY 1,2,3 ORDER BY 4 DESC", [companyId, from, to]),
  }));
}
