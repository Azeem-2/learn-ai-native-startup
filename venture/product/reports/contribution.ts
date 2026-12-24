// What is left of each customer's money after the work is paid for, from usage rows and accepted months.
//   DATABASE_URL=... node reports/contribution.ts 2026-12
// It prints customers as numbers, never names. Contribution I: after models, runtime and review.
// Contribution II: also after each worker's and the platform's fixed costs.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openDb, type Db } from "../src/core/db.ts";

/** Where a number comes from. A guess stays labelled as one, all the way to the page. */
export interface Figure { value: number; source: "measured" | "bill" | "quoted" | "guess" }
export interface Costs {
  /** What one unit of another currency is worth in dollars, for prices that aren't in dollars. */
  usdFor?: Record<string, Figure>;
  reviewerUsdPerHour: Figure;
  /** For an answer given where we can't time it, such as inside an AI app. */
  minutesWhenNotTimed: Figure;
  runtimeUsdPerJob: Figure; privacyFilterUsdPerMonth: Figure; workerUsdPerMonth: Record<string, Figure>; platformUsdPerMonth: Figure;
}
export interface CustomerMonth {
  revenueUsd: number; closes: number; jobs: number;
  models: { worker: string; model: string; calls: number; tokensIn: number; tokensOut: number; usd: number }[];
  reviewMinutes: number; timedReviews: number; untimedReviews: number;
}
export interface Line { name: string; usd: number; guess: boolean }
export interface Statement { revenue: number; costs: Line[]; contribution1: number; fixed: Line[]; contribution2: number; margin1: number | null }

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const isGuess = (...f: Figure[]) => f.some((x) => x.source === "guess");
/** One customer's month. `customers` is how many share the fixed costs. */
export function statement(m: CustomerMonth, c: Costs, customers: number): Statement {
  const minutes = m.reviewMinutes + m.untimedReviews * c.minutesWhenNotTimed.value;
  const costs: Line[] = [
    { name: "Models", usd: sum(m.models.map((x) => x.usd)), guess: false },
    { name: "Runtime", usd: m.jobs * c.runtimeUsdPerJob.value, guess: isGuess(c.runtimeUsdPerJob) },
    { name: "Privacy filter", usd: c.privacyFilterUsdPerMonth.value / customers, guess: isGuess(c.privacyFilterUsdPerMonth) },
    { name: "Review", usd: (minutes / 60) * c.reviewerUsdPerHour.value, guess: isGuess(c.reviewerUsdPerHour) || (m.untimedReviews > 0 && isGuess(c.minutesWhenNotTimed)) },
  ];
  const fixed: Line[] = [
    ...Object.entries(c.workerUsdPerMonth).map(([w, f]) => ({ name: `Worker: ${w}`, usd: f.value / customers, guess: isGuess(f) })),
    { name: "Platform", usd: c.platformUsdPerMonth.value / customers, guess: isGuess(c.platformUsdPerMonth) },
  ];
  const contribution1 = m.revenueUsd - sum(costs.map((l) => l.usd));
  return { revenue: m.revenueUsd, costs, contribution1, fixed, contribution2: contribution1 - sum(fixed.map((l) => l.usd)), margin1: m.revenueUsd > 0 ? contribution1 / m.revenueUsd : null };
}
/** The model cost of each worker, over all customers. Revenue comes from closed months, so it isn't split between workers. */
export function byWorker(months: CustomerMonth[]) {
  const out = new Map<string, { calls: number; usd: number; models: Map<string, number> }>();
  for (const x of months.flatMap((m) => m.models)) {
    const w = out.get(x.worker) ?? { calls: 0, usd: 0, models: new Map<string, number>() };
    w.calls += x.calls; w.usd += x.usd; w.models.set(x.model, (w.models.get(x.model) ?? 0) + x.usd);
    out.set(x.worker, w);
  }
  return out;
}
/** Compares our own figures with the providers' bills. Anything more than five percent apart needs a reason. */
export function reconcile(ours: Record<string, number>, bills: Record<string, number>) {
  return [...new Set([...Object.keys(ours), ...Object.keys(bills)])].sort().map((name) => {
    const a = ours[name] ?? 0, b = bills[name] ?? 0, apart = b === 0 ? (a === 0 ? 0 : 1) : Math.abs(a - b) / b;
    return { name, ours: a, bill: b, apart, explain: apart > 0.05 };
  });
}
/** Reads one company at a time, behind its own wall. */
export async function customerMonth(db: Db, companyId: string, month: string, usdFor: Costs["usdFor"] = readCosts().usdFor): Promise<CustomerMonth> {
  const range = [companyId, `${month}-01`];
  return db.tx(companyId, async (q) => {
    const during = (column: string) => `${column} >= $2::date AND ${column} < $2::date + interval '1 month'`;
    const takings = await q(`SELECT currency, count(*)::int AS closes, sum(price)::float AS total FROM billable_results WHERE company_id = $1 AND state <> 'credited' AND ${during("accepted_at")} GROUP BY currency`, range);
    const usd = takings.reduce((all, x) => { const rate = x.currency === "USD" ? 1 : usdFor?.[x.currency]?.value; if (!rate) throw new Error(`Add what one ${x.currency} is worth in dollars to reports/costs.json.`); return all + x.total * rate; }, 0);
    const [jobs] = await q(`SELECT count(*)::int AS n FROM assignments WHERE company_id = $1 AND ${during("started_at")}`, range);
    const models = await q(`SELECT split_part(worker, '@', 1) AS worker, model, count(*)::int AS calls, sum(tokens_in)::float AS "tokensIn", sum(tokens_out)::float AS "tokensOut", sum(cost_usd)::float AS usd FROM usage_rows WHERE company_id = $1 AND model IS NOT NULL AND ${during("at")} GROUP BY 1, 2 ORDER BY 1, 2`, range);
    const [timed] = await q(`SELECT count(*)::int AS n, coalesce(sum(review_minutes),0)::float AS minutes FROM usage_rows WHERE company_id = $1 AND kind = 'review' AND ${during("at")}`, range);
    const [answers] = await q(`SELECT count(*)::int AS n FROM door_records WHERE company_id = $1 AND (kind = 'approval' OR (kind = 'outcome' AND body->>'outcome' = 'REJECTED')) AND ${during("recorded_at")}`, range);
    return { revenueUsd: usd, closes: takings.reduce((n, x) => n + x.closes, 0), jobs: jobs!.n, models: models as CustomerMonth["models"], reviewMinutes: timed!.minutes, timedReviews: timed!.n, untimedReviews: Math.max(0, answers!.n - timed!.n) };
  });
}
export async function everyCustomer(db: Db, month: string): Promise<CustomerMonth[]> {
  const ids = (await db.lookup((q) => q<{ company_id: string }>("SELECT company_ids() AS company_id"))).map((r) => r.company_id), out: CustomerMonth[] = [];
  for (const id of ids) { const m = await customerMonth(db, id, month); if (m.jobs || m.closes || m.models.length) out.push(m); }
  return out;
}
export const readCosts = (): Costs => JSON.parse(readFileSync(new URL("./costs.json", import.meta.url), "utf8")).figures as Costs;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const month = process.argv[2] ?? "";
  if (!/^\d{4}-\d{2}$/.test(month) || !process.env.DATABASE_URL) throw new Error("Use: DATABASE_URL=... node reports/contribution.ts 2026-12");
  const months = await everyCustomer(openDb(process.env.DATABASE_URL), month), costs = readCosts(), usd = (n: number) => n.toFixed(2);
  console.log(`${month}: ${months.length} customers worked. A ~ marks a figure that rests on a guess.`);
  months.forEach((m, i) => {
    const s = statement(m, costs, months.length);
    console.log(`\nCustomer ${i + 1}: ${m.closes} accepted months, ${m.jobs} jobs`);
    console.table(Object.fromEntries([["Revenue", usd(s.revenue)], ...s.costs.map((l) => [l.name, `${l.guess ? "~" : ""}-${usd(l.usd)}`]), ["Contribution I", usd(s.contribution1)], ...s.fixed.map((l) => [l.name, `${l.guess ? "~" : ""}-${usd(l.usd)}`]), ["Contribution II", usd(s.contribution2)]]));
  });
  console.table([...byWorker(months)].map(([worker, w]) => ({ worker, calls: w.calls, model_usd: usd(w.usd) })));
}
