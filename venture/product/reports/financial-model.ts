// Twelve months of customers, money in, money out and cash, in three scenarios. Also who owns what after selling shares.
//   node reports/financial-model.ts
// The numbers are in financial-model.json, and each one says whether it was measured, quoted, on a bill, or is a guess.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const Figure = z.object({ value: z.number(), source: z.enum(["measured", "bill", "quoted", "guess"]), why: z.string().optional() });
const Route = z.object({ name: z.string(), /** Each unit, such as one closed month or one project. */ pricePerUnit: Figure, variableCost: Figure, /** In a month, for each customer. */ unitsPerCustomer: Figure, /** A project or a course, not something they buy again each month. */ soldOnce: z.boolean().optional() });
export const Inputs = z.object({ startingCash: Figure, fixedPerMonth: z.record(z.string(), Figure), routes: z.record(z.string(), Route), firstSaleMonth: z.record(z.string(), z.number().int().min(1)), paidAfterMonths: Figure, feeShare: Figure });
export const Scenario = z.object({ name: z.string(), newCustomers: z.record(z.string(), z.array(z.number().min(0)).length(12)), monthlyLoss: z.number().min(0).max(1), costMore: z.number() });
export type Inputs = z.infer<typeof Inputs>;
export type Scenario = z.infer<typeof Scenario>;
export interface Month { month: number; customers: number; revenue: number; byRoute: Record<string, number>; contribution: number; fixed: number; result: number; cash: number }

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** What is left of one unit after the work and the payment fee. */
export const perUnit = (i: Inputs, route: string, s: Pick<Scenario, "costMore"> = { costMore: 0 }) => { const r = i.routes[route]!; return r.pricePerUnit.value * (1 - i.feeShare.value) - r.variableCost.value * (1 + s.costMore); };
/** How many units a month cover the fixed costs, or null when every unit loses money. */
export const breakEven = (fixed: number, contribution: number) => (contribution > 0 ? Math.ceil(fixed / contribution) : null);

export function plan(i: Inputs, s: Scenario): { months: Month[]; runsOutIn: number | null; runwayMonths: number } {
  const fixed = sum(Object.values(i.fixedPerMonth).map((f) => f.value)), have: Record<string, number> = {}, takings: number[] = [], months: Month[] = [];
  let cash = i.startingCash.value, runsOutIn: number | null = null, runwayMonths = 0, flow = 0;
  for (let m = 1; m <= 12; m++) {
    const byRoute: Record<string, number> = {};
    let contribution = 0, spent = 0;
    for (const [route, joining] of Object.entries(s.newCustomers)) {
      have[route] = (i.routes[route]!.soldOnce ? 0 : (have[route] ?? 0) * (1 - s.monthlyLoss)) + (m >= (i.firstSaleMonth[route] ?? 1) ? joining[m - 1]! : 0);
      const r = i.routes[route]!, units = have[route]! * r.unitsPerCustomer.value;
      byRoute[route] = units * r.pricePerUnit.value;
      contribution += units * perUnit(i, route, s);
      spent += units * r.variableCost.value * (1 + s.costMore);
    }
    const revenue = sum(Object.values(byRoute)), before = cash;
    takings.push(revenue * (1 - i.feeShare.value));
    flow = (takings[m - 1 - i.paidAfterMonths.value] ?? 0) - spent - fixed;
    cash += flow;
    if (runsOutIn === null && cash < 0) { runsOutIn = m; runwayMonths = m - 1 + before / -flow; }
    months.push({ month: m, customers: sum(Object.values(have)), revenue, byRoute, contribution, fixed, result: contribution - fixed, cash });
  }
  if (runsOutIn === null) runwayMonths = flow >= 0 ? Infinity : 12 + cash / -flow; // as if month 12 went on and on
  return { months, runsOutIn, runwayMonths };
}

export interface Round { /** What the company is agreed to be worth just before the money. */ preMoney: number; raised: number; /** New shares for future hires, as a part of the whole afterwards. The owners before the round pay for it. */ pool: number }
/** Who owns what, in percent, before the first round and after each. Ordinary shares only: no notes, options terms or preferences. */
export function afterRounds(owners: [string, number][], rounds: Round[]): Record<string, number>[] {
  if (Math.abs(sum(owners.map(([, share]) => share)) - 100) > 1e-9) throw new Error("The owners' shares must add up to 100.");
  const tables: Record<string, number>[] = [Object.fromEntries(owners)];
  rounds.forEach((r, n) => {
    const investor = r.raised / (r.preMoney + r.raised), left = 1 - investor - r.pool;
    if (left <= 0) throw new Error("This round would leave nothing for the owners.");
    const next = Object.fromEntries(Object.entries(tables.at(-1)!).map(([who, share]) => [who, share * left]));
    next[`Round ${n + 1}`] = investor * 100;
    if (r.pool) next["Option pool"] = (next["Option pool"] ?? 0) + r.pool * 100;
    tables.push(next);
  });
  return tables;
}

const File = z.object({ note: z.string(), inputs: Inputs, scenarios: z.array(Scenario), shares: z.object({ note: z.string(), owners: z.array(z.tuple([z.string(), z.number()])), rounds: z.array(z.object({ preMoney: z.number().positive(), raised: z.number().positive(), pool: z.number().min(0).max(0.9) })) }) });
export const readInputs = () => File.parse(JSON.parse(readFileSync(new URL("./financial-model.json", import.meta.url), "utf8")));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { note, inputs, scenarios, shares } = readInputs(), money = (n: number) => Math.round(n).toLocaleString("en-US"), fixed = sum(Object.values(inputs.fixedPerMonth).map((f) => f.value));
  console.log(note);
  for (const route of Object.keys(inputs.routes)) console.log(`${inputs.routes[route]!.name}: ${perUnit(inputs, route).toFixed(2)} left of each. It takes ${breakEven(fixed, perUnit(inputs, route)) ?? "no number of them"} a month to cover ${money(fixed)} of fixed costs.`);
  for (const s of scenarios) {
    const p = plan(inputs, s);
    console.log(`\n${s.name}: ${p.runsOutIn ? `the money runs out in month ${p.runsOutIn}` : p.runwayMonths === Infinity ? "covers its costs by month 12" : `money for ${p.runwayMonths.toFixed(1)} months`}`);
    console.table(p.months.map((m) => ({ month: m.month, customers: m.customers.toFixed(1), ...Object.fromEntries(Object.entries(m.byRoute).map(([r, v]) => [r, money(v)])), contribution: money(m.contribution), fixed: money(m.fixed), result: money(m.result), cash: money(m.cash) })));
  }
  console.log(`\n${shares.note}`);
  console.table(afterRounds(shares.owners, shares.rounds).map((t, n) => ({ after: n ? `round ${n}` : "start", ...Object.fromEntries(Object.entries(t).map(([who, v]) => [who, `${v.toFixed(1)}%`])) })));
}
