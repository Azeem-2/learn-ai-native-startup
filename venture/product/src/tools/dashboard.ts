// A screen put together for one question. The model picks approved parts and, for each, one query from a
// fixed list. It never sends a figure: every value is fetched here, as the signed-in person.
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { fromUnits, toUnits } from "../core/money.ts";
import { recheck, type Tenant } from "../core/tenant.ts";
import { Period } from "../dsor/operations.ts";
import { periodRange } from "../dsor/port.ts";
import { askBooks, type BooksQuestion } from "./books.ts";
import { closeStatus } from "./status.ts";
import { waitingRequests } from "./requests.ts";
import { requestView } from "./review.ts";

export const DASHBOARD_BUDGET = 40_000;
const MEASURE = z.enum(["spending", "income", "profit", "cash_change"]);
export const DashboardInput = z.object({
  period: Period.describe("The month the dashboard is about, yyyy-mm. Trends end with it."),
  parts: z.array(z.discriminatedUnion("part", [
    z.object({ part: z.literal("figure").describe("One number for the month, with the month before beside it. For 'how much did we spend?'"), query: MEASURE }),
    z.object({ part: z.literal("comparison").describe("The month split up, largest first. For 'what did we spend it on?' or 'who are our biggest customers?'"), query: z.enum(["spending_by_account", "spending_by_supplier", "income_by_account", "income_by_customer"]) }),
    z.object({ part: z.literal("trend").describe("One measure for each of the last six months. For 'is it going up?'"), query: MEASURE }),
    z.object({ part: z.literal("status_board").describe("Where the month's close stands. For 'are we closed yet?'"), query: z.literal("close") }),
    z.object({ part: z.literal("action_list").describe("What waits for a person. For 'what needs my attention?'"), query: z.enum(["open_questions", "waiting_requests"]) }),
  ])).min(1).max(5).describe("One to five parts, the most important first. Use only the parts that answer the question."),
});
type Input = z.infer<typeof DashboardInput>;

const Row = z.object({ label: z.string(), amount: z.string(), currency: z.string() });
export const DashboardView = z.object({
  view: z.literal("dashboard"), company: z.string(), period: z.string(), closed: z.boolean(), as_of: z.string(),
  parts: z.array(z.discriminatedUnion("part", [
    z.object({ part: z.literal("figure"), title: z.string(), rows: z.array(Row), before: z.array(Row), source_count: z.number(), hidden: z.array(z.string()) }),
    z.object({ part: z.enum(["comparison", "trend"]), title: z.string(), rows: z.array(Row), more: z.number(), source_count: z.number(), hidden: z.array(z.string()) }),
    z.object({ part: z.literal("status_board"), title: z.string(), items: z.array(z.object({ label: z.string(), value: z.string(), state: z.enum(["done", "waiting"]) })), message: z.string() }),
    z.object({ part: z.literal("action_list"), title: z.string(), items: z.array(z.object({ id: z.string(), text: z.string() })), more: z.number() }),
  ])),
});
export type DashboardView = z.infer<typeof DashboardView>;

const NAME = { spending: "Spending", income: "Income", profit: "Profit", cash_change: "Change in cash" } as const;
const BY = { spending_by_account: ["spending", "account", "Spending by account"], spending_by_supplier: ["spending", "counterparty", "Spending by supplier"], income_by_account: ["income", "account", "Income by account"], income_by_customer: ["income", "counterparty", "Income by customer"] } as const;
const MONTHS = 6, MOST = 8;
export const monthBefore = (period: string, n = 1) => { const [y, m] = period.split("-").map(Number) as [number, number]; return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7); };

export async function dashboardView(core: Core, tenant: Tenant, input: Input): Promise<DashboardView> {
  const t = await recheck(core.db, tenant), { period } = input;
  const ask = (q: Partial<BooksQuestion> & Pick<BooksQuestion, "measure">, from = period, to = period) => askBooks(core, t, { group_by: "none", ...q, from: periodRange(from).from, to: periodRange(to).to });
  const status = await closeStatus(core, t, period), [company] = await core.db.tx(t.companyId, (q) => q("SELECT name FROM companies WHERE company_id = $1", [t.companyId]));
  const totals = (a: { totals: { currency: string; amount: string }[] }, label: string) => a.totals.map((x) => ({ label, ...x }));
  const parts: DashboardView["parts"] = [];
  for (const p of input.parts) {
    if (p.part === "figure") {
      const now = await ask({ measure: p.query }), last = monthBefore(period), before = await ask({ measure: p.query }, last, last);
      parts.push({ part: "figure", title: NAME[p.query], rows: totals(now, period), before: totals(before, last), source_count: now.source_count, hidden: now.hidden });
    } else if (p.part === "comparison") {
      const [measure, group_by, title] = BY[p.query], a = await ask({ measure, group_by });
      const rows = a.groups.map(({ label, amount, currency }) => ({ label: label.slice(0, 80), amount, currency })), rest = rows.slice(MOST);
      const other = [...new Set(rest.map((r) => r.currency))].map((currency) => ({ label: "Everything else", currency, amount: fromUnits(rest.filter((r) => r.currency === currency).reduce((s, r) => s + toUnits(r.amount), 0n)) }));
      parts.push({ part: "comparison", title, rows: [...rows.slice(0, MOST), ...other], more: rest.length, source_count: a.source_count, hidden: a.hidden });
    } else if (p.part === "trend") {
      const from = monthBefore(period, MONTHS - 1), a = await ask({ measure: p.query, group_by: "month" }, from, period), months = Array.from({ length: MONTHS }, (_, i) => monthBefore(period, MONTHS - 1 - i));
      // A month with nothing in the books is shown as zero, because that is what the books say.
      parts.push({ part: "trend", title: `${NAME[p.query]} by month`, rows: a.totals.flatMap(({ currency }) => months.map((m) => ({ label: m, currency, amount: a.groups.find((g) => g.key === m && g.currency === currency)?.amount ?? "0.00" }))), more: 0, source_count: a.source_count, hidden: a.hidden });
    } else if (p.part === "status_board") {
      const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`, item = (label: string, x: number, one: string, many: string) => ({ label, value: x ? n(x, one, many) : "None", state: x ? "waiting" as const : "done" as const });
      parts.push({ part: "status_board", title: `The close of ${period}`, message: status.closed ? "Closed and signed off." : status.case_file.find((r) => r.topic === "status")?.text ?? "Not started.",
        items: [item("Bank lines with no entry", status.unmatched, "line", "lines"), item("Questions for the owner", status.open_questions, "question", "questions"), item("Waiting for a reviewer", status.waiting_approvals, "request", "requests"), { label: "Signed off", value: status.closed ? "Yes" : "Not yet", state: status.closed ? "done" : "waiting" }] });
    } else {
      const all = p.query === "open_questions"
        ? (await core.db.tx(t.companyId, (q) => q("SELECT id, question FROM questions WHERE company_id = $1 AND period = $2 AND answer IS NULL ORDER BY asked_at, id", [t.companyId, period]))).map((x) => ({ id: x.id as string, text: String(x.question).slice(0, 240) }))
        : (await waitingRequests(core, t, period)).map(requestView).map((r) => ({ id: r.id, text: [r.what, r.who, r.lines.filter((l) => !l.amount.startsWith("-")).map((l) => `${l.amount} ${l.currency}`).join(", ")].filter(Boolean).join(", ").slice(0, 240) }));
      parts.push({ part: "action_list", title: p.query === "open_questions" ? "Questions for the owner" : "Waiting for a reviewer", items: all.slice(0, MOST), more: Math.max(0, all.length - MOST) });
    }
  }
  return { view: "dashboard", company: company?.name ?? "", period, closed: status.closed, as_of: status.as_of, parts };
}
export function dashboardText(v: DashboardView): string {
  const money = (r: { label: string; amount: string; currency: string }) => `${r.label} ${r.amount} ${r.currency}`;
  return [`${v.company}, ${v.period}, as of ${v.as_of}. The month is ${v.closed ? "closed" : "not closed, so figures can still change"}.`, ...v.parts.map((p) => {
    switch (p.part) {
      case "figure": return `${p.title}: ${p.rows.map(money).join(", ") || "nothing in the books"}. The month before: ${p.before.map(money).join(", ") || "nothing"}. From ${p.source_count} entries.${p.hidden.length ? ` ${p.hidden.join(" ")}` : ""}`;
      case "comparison": case "trend": return `${p.title}: ${p.rows.map(money).join("; ") || "nothing in the books"}. From ${p.source_count} entries.${p.hidden.length ? ` ${p.hidden.join(" ")}` : ""}`;
      case "status_board": return `${p.title}: ${p.message} ${p.items.map((i) => `${i.label}: ${i.value}`).join(". ")}.`;
      case "action_list": return `${p.title}: ${p.items.map((i) => `${i.text} (${i.id})`).join("; ") || "nothing waits"}.${p.more ? ` ${p.more} more.` : ""}`;
    }
  })].join("\n");
}
