// The founder's weekly brief (steps 42 and 46). The `office` worker writes it from counts, with no model, and it
// is sent without anyone asking. It names companies by ID and never repeats what a customer wrote.
import type { Core } from "../core/app.ts";
import { companyWeeks, weekly, weeklyText, weekOf, type CompanyWeeks } from "./weekly.ts";

const RENEWAL_DAYS = 30; // how early a renewal is worth a call.
interface Standing { id: string; plan: string; days: number | null; overdue: number; waiting: number; disputes: number; stuck: string[] }
async function standing(core: Core, id: string): Promise<Standing> {
  const [r] = await core.db.tx(id, (q) => q(`SELECT c.plan, ceil(extract(epoch FROM b.paid_until - now()) / 86400)::int AS days,
      (SELECT count(*) FROM feedback f WHERE f.company_id = c.company_id AND closed_at IS NULL AND answer_by < now())::int AS overdue,
      (SELECT count(*) FROM feedback f WHERE f.company_id = c.company_id AND closed_at IS NULL)::int AS waiting,
      (SELECT count(*) FROM disputes d WHERE d.company_id = c.company_id AND decision IS NULL)::int AS disputes,
      ARRAY(SELECT j.period FROM close_jobs j LEFT JOIN periods p USING (company_id, period) WHERE j.company_id = c.company_id AND p.closed_at IS NULL AND j.started_at < now() - interval '14 days' ORDER BY 1) AS stuck
    FROM companies c LEFT JOIN billing_accounts b USING (company_id) WHERE c.company_id = $1`, [id]));
  return { id, plan: r!.plan, days: r!.days, overdue: r!.overdue, waiting: r!.waiting, disputes: r!.disputes, stuck: r!.stuck };
}
export async function founderBrief(core: Core, now: Date): Promise<string | null> {
  if (await core.workerStopped("office", "*")) return null;
  const ids = (await core.db.lookup((q) => q<{ id: string }>("SELECT company_ids() AS id"))).map((r) => r.id), weeks: CompanyWeeks[] = [], all: Standing[] = [];
  for (const id of ids) { const s = await standing(core, id); all.push(s); if (s.plan !== "sandbox") weeks.push(await companyWeeks(core.db, id)); } // a demo isn't a customer, but the people who try it may write to us
  const last = new Date(now.getTime() - 7 * 86_400_000), line = (s: string) => `- ${s}`, part = (title: string, items: string[], none: string) => [``, title, ...(items.length ? items.map(line) : [none])];
  const ending = all.filter((s) => s.plan === "standard" && s.days !== null && s.days <= RENEWAL_DAYS).sort((a, b) => a.days! - b.days!);
  return [weeklyText(weekly(weeks, weekOf(last))),
    ...part("Renewals", ending.map((s) => (s.days! < 0 ? `${s.id}: ended ${-s.days!} days ago` : `${s.id}: ${s.days} days left`)), "None in the next 30 days."),
    ...part("Customers waiting for us", all.filter((s) => s.waiting || s.disputes).map((s) => `${s.id}: ${s.waiting} messages open, ${s.overdue} late, ${s.disputes} disputes`), "Nobody."),
    ...part("Closes open for more than two weeks", all.filter((s) => s.stuck.length).map((s) => `${s.id}: ${s.stuck.join(", ")}`), "None."),
    "", "One question for you: which of these would still happen if you were away this week?"].join("\n");
}
