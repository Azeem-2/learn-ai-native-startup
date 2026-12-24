// Ledger Desk's first guess at one monthly close for one shop. EVERY number below is a guess:
// no interview has been held and no job has been measured. Replace them after steps 12 and 18.
import { biggestLine, contribution, priceFloor, priceJob, type Assumption, type Job, type Prices } from "./model.ts";

const guess = (value: number): Assumption => ({ value, source: { kind: "guessed" } });
const work = (name: string, model: string, items: number, tokensIn: number, tokensOut: number) =>
  ({ name, model, itemsPerJob: guess(items), tokensInPerItem: guess(tokensIn), tokensOutPerItem: guess(tokensOut) });

export const prices: Prices = {
  readOn: "2026-12-13", // https://platform.claude.com/docs/en/about-claude/pricing
  perMillionTokens: { "claude-sonnet-5-5": { input: 2, output: 10 }, "claude-haiku-5-5": { input: 0.1, output: 0.5 } },
};
export const monthlyClose: Job = {
  work: [
    work("Categorize transactions", "claude-sonnet-5-5", 200, 1700, 100),
    work("Match bank lines", "claude-haiku-5-5", 40, 1200, 80), // most lines are matched by code, with no model
    work("Chase exceptions", "claude-sonnet-5-5", 10, 2500, 300),
    work("Prepare the reports", "claude-sonnet-5-5", 1, 12000, 1500),
  ],
  runtimeUsd: guess(0.05),
  reviewMinutes: guess(30),
  reviewerUsdPerHour: guess(40),
};

if (process.argv[1]?.endsWith("ledger-desk.ts")) {
  const cost = priceJob(monthlyClose, prices);
  console.table(cost.lines.map((l) => ({ ...l, usd: l.usd.toFixed(3) })));
  console.log("Total", cost.totalUsd.toFixed(2), "| biggest line:", biggestLine(cost).name);
  console.log("Price floor at 50% and 70%:", priceFloor(monthlyClose, prices, 0.5).toFixed(2), priceFloor(monthlyClose, prices, 0.7).toFixed(2));
  for (const p of [15, 50, 100, 150]) console.log(`At $${p}:`, contribution(monthlyClose, prices, p));
}
