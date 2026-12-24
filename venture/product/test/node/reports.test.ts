import { describe, expect, it } from "vitest";
import { byWorker, customerMonth, readCosts, reconcile, statement, type Costs, type CustomerMonth } from "../../reports/contribution.ts";
import { change, table } from "../../reports/sensitivity.ts";
import { companyWeeks, weekly, weeklyText, weekOf } from "../../src/ops/weekly.ts";
import { MODELS } from "../../src/router/models.ts";
import { admin, db, expense, makeShop } from "../support/seed.ts";
import { testCore } from "../support/core.ts";

const known = (value: number) => ({ value, source: "bill" as const });
const costs: Costs = { reviewerUsdPerHour: known(60), minutesWhenNotTimed: { value: 2, source: "guess" }, runtimeUsdPerJob: known(0.01), privacyFilterUsdPerMonth: known(10), workerUsdPerMonth: { bookkeeper: known(4) }, platformUsdPerMonth: known(20) };
const month = (over: Partial<CustomerMonth> = {}): CustomerMonth => ({ revenueUsd: 49, closes: 1, jobs: 100, reviewMinutes: 10, timedReviews: 5, untimedReviews: 0, models: [{ worker: "bookkeeper", model: MODELS.main.id, calls: 10, tokensIn: 1_000_000, tokensOut: 100_000, usd: 3 }], ...over });

describe("the contribution statement", () => {
  it("takes models, runtime, the privacy filter and review from revenue, then the fixed costs", () => {
    const s = statement(month(), costs, 2);
    expect(Object.fromEntries(s.costs.map((l) => [l.name, l.usd]))).toEqual({ Models: 3, Runtime: 1, "Privacy filter": 5, Review: 10 });
    expect([s.contribution1, s.contribution2, s.costs.some((l) => l.guess)]).toEqual([30, 18, false]);
  });
  it("says when a figure rests on a guess, and gives no margin without revenue", () => {
    const s = statement(month({ untimedReviews: 5, revenueUsd: 0 }), costs, 1);
    expect(s.costs.find((l) => l.name === "Review")).toEqual({ name: "Review", usd: 20, guess: true });
    expect(s.margin1).toBeNull();
    expect(Object.values(readCosts()).flatMap((f) => ("source" in f ? [f.source] : []))).not.toContain("measured"); // nothing has been measured yet
  });
  it("reads only one company's own month, and counts an answer we couldn't time", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), { core } = testCore();
    for (const s of [a, b]) await admin("INSERT INTO usage_rows (company_id, key, job_id, correlation_id, kind, worker, model, tokens_in, tokens_out, cost_usd, at) VALUES ($1,'k1','j','c','conversation','bookkeeper@1','m',10,5,0.5,'2026-03-31T23:59:59Z'), ($1,'k2','j','c','conversation','bookkeeper@2','m',10,5,0.25,'2026-03-01'), ($1,'k3','j','c','conversation','bookkeeper@2','m',10,5,9,'2026-04-01')", [s.id]);
    await admin("INSERT INTO billable_results (company_id, id, accepted_by, price, currency, accepted_at, state) VALUES ($1,'close:2026-02','r','49.00','USD','2026-03-02','accepted'), ($1,'close:2026-01','r','49.00','USD','2026-03-02','credited')", [a.id]);
    await admin("INSERT INTO billable_results (company_id, id, accepted_by, price, currency, accepted_at, state) VALUES ($1,'close:rupees','r','9000.00','PKR','2026-03-05','accepted')", [b.id]);
    expect((await customerMonth(db, b.id, "2026-03", { PKR: { value: 0.0036, source: "guess" } })).revenueUsd).toBeCloseTo(32.4);
    await expect(customerMonth(db, b.id, "2026-03", {})).rejects.toThrow(/PKR/);
    await admin("DELETE FROM billable_results WHERE id = 'close:rupees' AND company_id = $1", [b.id]);
    const m = await customerMonth(db, a.id, "2026-03");
    expect(m).toMatchObject({ revenueUsd: 49, closes: 1, models: [{ worker: "bookkeeper", calls: 2, usd: 0.75 }] });
    expect((await customerMonth(db, b.id, "2026-03")).revenueUsd).toBe(0);
    const r = await core.door.command(await a.as("owner"), "post_entry", expense("900.00"), "job-00001"), now = new Date().toISOString().slice(0, 7);
    await core.door.answer(await a.as("reviewer"), r.proposalId!, "approve");
    expect(await customerMonth(db, a.id, now)).toMatchObject({ timedReviews: 0, untimedReviews: 1 });
  });
  it("adds up each worker, and flags a bill more than five percent away", () => {
    expect(byWorker([month(), month()]).get("bookkeeper")).toMatchObject({ calls: 20, usd: 6 });
    expect(reconcile({ models: 100, runtime: 10 }, { models: 104, runtime: 12, email: 3 }).map((r) => [r.name, r.explain])).toEqual([["email", true], ["models", false], ["runtime", true]]);
  });
});
describe("sensitivity", () => {
  it("moves the right lines, and never above what was billed for work that didn't change", () => {
    const m = month(), usd = (c: object) => change(m, c).models[0]!.usd;
    expect(usd({})).toBeCloseTo(3);
    expect(usd({ context: 2 })).toBeGreaterThan(usd({}));
    expect(usd({ smallShare: 1 })).toBeLessThan(0.2);
    expect(change(m, { review: 0.5 }).reviewMinutes).toBe(5);
    const t = table([m, m], costs);
    expect(t.find((x) => x.name === "Half the reviews")!.contribution1).toBeGreaterThan(t[0]!.contribution1);
  });
});
describe("the weekly report", () => {
  it("counts companies, work and what people left as it was, one company at a time", async () => {
    const a = await makeShop("A"), b = await makeShop("B");
    for (const s of [a, b]) await admin("UPDATE companies SET created_at = '2026-03-03' WHERE company_id = $1", [s.id]);
    const job = (shop: string, id: string, at: string, outcome: string | null, person = "u") => admin("INSERT INTO assignments (company_id, id, worker, worker_version, activity, person, correlation_id, started_at, outcome) VALUES ($1,$2,'bookkeeper','1','conversation',$5,$2,$3,$4)", [shop, id, at, outcome, person]);
    await job(a.id, "a1", "2026-03-04", "accepted"); await job(a.id, "a2", "2026-03-11", "corrected"); await job(a.id, "a3", "2026-03-12", null); await job(a.id, "a4", "2026-03-12", "accepted", "system:close"); await job(b.id, "b1", "2026-03-04", null);
    await admin("INSERT INTO usage_rows (company_id, key, job_id, correlation_id, kind, worker, cost_usd) VALUES ($1,'u1','a2','a2','conversation','bookkeeper',0.04)", [a.id]);
    await admin("INSERT INTO billable_results (company_id, id, accepted_by, price, currency, accepted_at, state) VALUES ($1,'close:2026-02','r','49.00','USD','2026-03-12','accepted')", [a.id]);
    const r = weekly([await companyWeeks(db, a.id), await companyWeeks(db, b.id)], weekOf("2026-03-13"));
    expect(r).toEqual({ week: "2026-03-09", companies: 2, active: 1, activated: 1, jobs: 2, costPerJob: 0.02, autonomy: { untouched: 0, judged: 1 }, cohorts: [{ joined: "2026-03-02", companies: 2, stayed: [2, 1, null, null, null] }] });
    expect(weeklyText(r)).toContain("read counts, not percentages");
  });
  it("starts weeks on a Monday", () => expect(["2026-03-09", "2026-03-15", "2026-03-16"].map(weekOf)).toEqual(["2026-03-09", "2026-03-09", "2026-03-16"]));
});
