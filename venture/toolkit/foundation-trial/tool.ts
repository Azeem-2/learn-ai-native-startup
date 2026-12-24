// The worker's one tool. It only reads, and the records are made up.
import { z } from "zod";

const RECORDS = [
  { date: "2026-03-04", supplier: "Paper Barn", category: "supplies", cents: 4250 },
  { date: "2026-03-18", supplier: "Box and Bag", category: "supplies", cents: 11900 },
  { date: "2026-03-21", supplier: "City Power", category: "utilities", cents: 20310 },
  { date: "2026-02-11", supplier: "Paper Barn", category: "supplies", cents: 3800 },
];
export const SpendingInput = z.object({ category: z.enum(["supplies", "utilities"]), month: z.string().regex(/^\d{4}-\d\d$/) });
export const description = "Adds up what the shop spent in one category in one month, such as 2026-03. Returns the total and each purchase.";
export function spending(input: z.infer<typeof SpendingInput>) {
  const found = RECORDS.filter((r) => r.category === input.category && r.date.startsWith(input.month));
  const money = (cents: number) => (cents / 100).toFixed(2);
  return JSON.stringify({ total: money(found.reduce((sum, r) => sum + r.cents, 0)), currency: "USD", purchases: found.map((r) => ({ date: r.date, supplier: r.supplier, amount: money(r.cents) })) });
}
export const INSTRUCTIONS = "You answer questions about what one shop spent. Use the spending tool for every figure, and never add up amounts yourself. If the question is about anything else, say that you only answer questions about spending.";
