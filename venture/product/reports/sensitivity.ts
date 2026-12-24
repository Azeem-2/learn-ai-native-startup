// What happens to contribution when the review rate, the model mix or the context length changes.
//   DATABASE_URL=... node reports/sensitivity.ts 2026-12
import { fileURLToPath } from "node:url";
import { openDb } from "../src/core/db.ts";
import { MODELS } from "../src/router/models.ts";
import { everyCustomer, readCosts, statement, type Costs, type CustomerMonth } from "./contribution.ts";

export interface Change { review?: number; context?: number; smallShare?: number }
/** review 0.5: half the requests go to a person. context 2: each call reads twice as much. smallShare 0.3: 30% of the main model's work moves to the small one. */
export function change(m: CustomerMonth, c: Change): CustomerMonth {
  const price = (id: string) => Object.values(MODELS).find((x) => x.id === id);
  return { ...m, reviewMinutes: m.reviewMinutes * (c.review ?? 1), untimedReviews: m.untimedReviews * (c.review ?? 1),
    models: m.models.map((x) => {
      const own = price(x.model);
      if (!own) return x; // a price we no longer keep, so its cost stays as it was billed
      const cost = (p: { input: number; output: number }) => (x.tokensIn * (c.context ?? 1) * p.input + x.tokensOut * p.output) / 1e6, share = x.model === MODELS.main.id ? (c.smallShare ?? 0) : 0;
      const scale = x.usd / ((x.tokensIn * own.input + x.tokensOut * own.output) / 1e6 || 1); // what caching and rounding really did to the bill
      return { ...x, usd: scale * ((1 - share) * cost(own) + share * cost(MODELS.small)) };
    }) };
}
export const CASES: [string, Change][] = [["As it was", {}], ["Half the reviews", { review: 0.5 }], ["Twice the reviews", { review: 2 }], ["Twice the context", { context: 2 }], ["Half the context", { context: 0.5 }], ["30% of the work on the small model", { smallShare: 0.3 }]];
export const table = (months: CustomerMonth[], costs: Costs) => CASES.map(([name, c]) => { const all = months.map((m) => statement(change(m, c), costs, months.length)), total = all.reduce((s, x) => s + x.contribution1, 0); return { name, contribution1: total, perCustomer: total / (months.length || 1) }; });

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const month = process.argv[2] ?? "";
  if (!/^\d{4}-\d{2}$/.test(month) || !process.env.DATABASE_URL) throw new Error("Use: DATABASE_URL=... node reports/sensitivity.ts 2026-12");
  console.table(table(await everyCustomer(openDb(process.env.DATABASE_URL), month), readCosts()));
}
