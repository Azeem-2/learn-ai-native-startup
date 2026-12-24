// The sums behind the plan (step 49). The inputs here are round numbers, so a person can check them by hand.
import { describe, expect, it } from "vitest";
import { afterRounds, breakEven, plan, readInputs, type Inputs, type Scenario } from "../../reports/financial-model.ts";

const g = (value: number) => ({ value, source: "guess" as const });
const base: Inputs = {
  startingCash: g(10_000), fixedPerMonth: { hosting: g(100), founders: g(900) },
  routes: { closes: { name: "Closes", pricePerUnit: g(50), variableCost: g(30), unitsPerCustomer: g(1) } }, firstSaleMonth: { closes: 1 }, paidAfterMonths: g(0), feeShare: g(0),
};
const flat = (over: Partial<Scenario> = {}): Scenario => ({ name: "test", newCustomers: { closes: Array.from({ length: 12 }, (_, i) => (i === 0 ? 10 : 0)) }, monthlyLoss: 0, costMore: 0, ...over });

describe("the financial model", () => {
  it("contribution, fixed costs and cash add up, month by month", () => {
    const p = plan(base, flat());
    expect(p.months).toHaveLength(12);
    expect(p.months[0]).toMatchObject({ customers: 10, revenue: 500, contribution: 200, fixed: 1000, result: -800, cash: 9200 });
    expect(p.months[11]!.cash).toBeCloseTo(10_000 - 12 * 800);
    expect([p.runsOutIn, p.runwayMonths]).toEqual([null, 12.5]); // 10,000 at 800 a month
  });
  it("says in which month the cash runs out", () => {
    const p = plan({ ...base, startingCash: g(2000) }, flat());
    expect([p.runsOutIn, p.runwayMonths]).toEqual([3, 2.5]);
  });
  it("a plan that earns more than it costs has no end to its runway", () => {
    expect(plan(base, flat({ newCustomers: { closes: [100, ...Array(11).fill(0)] } })).runwayMonths).toBe(Infinity);
  });
  it("break-even rounds up, and there is none when each sale loses money", () => {
    expect(breakEven(1000, 20)).toBe(50);
    expect(breakEven(1001, 20)).toBe(51);
    expect(breakEven(1000, 0)).toBeNull();
    expect(breakEven(1000, -5)).toBeNull();
  });
  it("customers leave, and late payers pay later", () => {
    const p = plan({ ...base, paidAfterMonths: g(1) }, flat({ monthlyLoss: 0.5 }));
    expect(p.months.slice(0, 3).map((m) => m.customers)).toEqual([10, 5, 2.5]);
    expect(p.months[0]!.cash).toBe(10_000 - 1000 - 300); // the work is paid for, the customer hasn't paid yet
    expect(p.months[1]!.cash).toBe(10_000 - 1300 - 1000 - 150 + 500);
  });
  it("processing fees come off what is charged, and a scenario can make the work dearer", () => {
    expect(plan({ ...base, feeShare: g(0.1) }, flat()).months[0]!.contribution).toBe(150);
    expect(plan(base, flat({ costMore: 0.5 })).months[0]!.contribution).toBe(50);
  });
  it("work sold once counts once, and a route that starts later earns nothing before", () => {
    const routes = { training: { name: "Training", pricePerUnit: g(300), variableCost: g(100), unitsPerCustomer: g(1), soldOnce: true } };
    const p = plan({ ...base, routes, firstSaleMonth: { training: 3 } }, flat({ newCustomers: { training: Array(12).fill(1) } }));
    expect(p.months.slice(0, 5).map((m) => m.revenue)).toEqual([0, 0, 300, 300, 300]);
  });
  it("one change moves only what it should", () => {
    const a = plan(base, flat()), b = plan({ ...base, fixedPerMonth: { ...base.fixedPerMonth, hosting: g(200) } }, flat());
    expect(b.months.map((m) => m.contribution)).toEqual(a.months.map((m) => m.contribution));
    expect(a.months[5]!.result - b.months[5]!.result).toBe(100);
  });
});

describe("selling shares", () => {
  it("one round: the investor's part is the money over the value after it, and the pool comes from the old owners", () => {
    const [before, after] = afterRounds([["Builder", 60], ["Expert", 40]], [{ preMoney: 4_000_000, raised: 1_000_000, pool: 0.1 }]);
    expect(before).toEqual({ Builder: 60, Expert: 40 });
    expect(after!["Round 1"]).toBeCloseTo(20);
    expect(after!["Option pool"]).toBeCloseTo(10);
    expect([after!.Builder, after!.Expert]).toEqual([expect.closeTo(42), expect.closeTo(28)]);
  });
  it("two more rounds still add up to 100, and nobody but the new investor and the pool grows", () => {
    const tables = afterRounds([["Builder", 60], ["Expert", 40]], [{ preMoney: 4e6, raised: 1e6, pool: 0.1 }, { preMoney: 15e6, raised: 5e6, pool: 0.1 }, { preMoney: 60e6, raised: 20e6, pool: 0 }]);
    for (const t of tables) expect(Object.values(t).reduce((a, b) => a + b, 0)).toBeCloseTo(100);
    for (const who of ["Builder", "Expert", "Round 1"]) for (let i = 2; i < tables.length; i++) expect(tables[i]![who]!).toBeLessThan(tables[i - 1]![who]!);
    expect(tables[2]!["Round 2"]).toBeCloseTo(25);
  });
  it("refuses shares that don't make 100, and a round that would leave nothing", () => {
    expect(() => afterRounds([["Builder", 60]], [])).toThrow(/100/);
    expect(() => afterRounds([["Builder", 100]], [{ preMoney: 1, raised: 9, pool: 0.2 }])).toThrow(/nothing/);
  });
});

it("our own inputs: three scenarios, and every number says where it comes from", () => {
  const { inputs, scenarios } = readInputs();
  expect(scenarios.map((s) => s.name)).toEqual(["Slow", "Expected", "Fast"]);
  for (const s of scenarios) for (const route of Object.keys(s.newCustomers)) expect([route, s.newCustomers[route]!.length, route in inputs.routes]).toEqual([route, 12, true]);
  const end = scenarios.map((s) => plan(inputs, s).months[11]!.customers);
  expect([...end].sort((a, b) => a - b)).toEqual(end);
});
