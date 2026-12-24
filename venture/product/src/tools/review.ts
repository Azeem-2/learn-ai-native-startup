// What a person sees when they review a month: the open questions with a suggestion each, and the requests
// waiting for a reviewer. The screen and the text answer are made from this one object.
import { z } from "zod";
import type { Core, Draft } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { recheck, type Tenant } from "../core/tenant.ts";
import { periodRange, type Entry } from "../dsor/port.ts";
import { waitingRequests } from "./requests.ts";

/** The most a review may weigh. The host passes all of it into the chat. A test holds us to it. */
export const REVIEW_BUDGET = 60_000;
const MOST = 40, short = (s: unknown, n = 160) => { const x = String(s ?? ""); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
const DAY = 86_400_000;

export const ReviewView = z.object({
  view: z.literal("review"), company: z.string(), period: z.string(), role: z.string(), can_answer: z.boolean(), can_approve: z.boolean(), closed: z.boolean(),
  accounts: z.array(z.object({ code: z.string(), name: z.string() })),
  questions: z.array(z.object({ id: z.string(), question: z.string(), line: z.object({ date: z.string(), description: z.string(), amount: z.string(), currency: z.string() }).nullable(), suggestion: z.object({ account: z.string(), reason: z.string() }).nullable() })),
  requests: z.array(z.object({ id: z.string(), what: z.string(), who: z.string(), note: z.string(), lines: z.array(z.object({ account: z.string(), amount: z.string(), currency: z.string() })), reasons: z.array(z.string()), rules: z.array(z.string()), yours: z.boolean() })),
  more: z.number(), draft: z.record(z.string(), z.object({ account: z.string().nullable(), note: z.string() })),
});
export type ReviewView = z.infer<typeof ReviewView>;

export const requestView = (r: { request_id: string; operation: string; details: Record<string, any>; reasons: string[]; rules: { document: string; version: string }[]; yours?: boolean }): ReviewView["requests"][number] => ({
  id: r.request_id, what: r.operation === "close_period" ? `Close the month ${r.details.period}` : r.operation === "reopen_period" ? `Open the month ${r.details.period} again` : r.operation === "match_bank_line" ? "Match a bank line to an entry" : `Record an entry dated ${r.details.date}`,
  who: short(r.details.counterparty), note: short(r.details.memo), lines: (r.details.lines ?? []).slice(0, 12), reasons: r.reasons.map((x) => short(x, 400)), rules: r.rules.map((x) => `${x.document} (${x.version.slice(0, 8)})`), yours: r.yours ?? false,
});

export async function reviewView(core: Core, tenant: Tenant, period: string): Promise<ReviewView> {
  const t = await recheck(core.db, tenant), range = periodRange(period), owner = may(t, "owner_only_accounts");
  const { data } = await core.door.read(t, "list_questions", async (p, me) => ({
    accounts: await p.listAccounts(me), lines: await p.listBankLines(me, range), closed: await p.isClosed(me, period),
    past: await p.listEntries(me, { from: new Date(Date.parse(range.from) - 180 * DAY).toISOString().slice(0, 10), to: range.to }),
  }));
  const accounts = data.accounts.filter((a) => owner || !a.ownerOnly), known = new Set(accounts.map((a) => a.code)), cash = new Set(data.accounts.filter((a) => a.kind === "asset").map((a) => a.code));
  const [company, open] = await core.db.tx(t.companyId, async (q) => [await q("SELECT name FROM companies WHERE company_id = $1", [t.companyId]),
    await q("SELECT id, bank_line_id, question, suggested_account FROM questions WHERE company_id = $1 AND period = $2 AND answer IS NULL ORDER BY asked_at, id", [t.companyId, period])] as const);
  const requests = await waitingRequests(core, t, period), draft = may(t, "answer_question") ? await core.drafts.get(t, period) : {};

  const suggest = (line: { description: string; amount: string } | undefined, saved: string | null) => {
    if (saved && known.has(saved)) return { account: saved, reason: "This is the account given last time." };
    if (!line) return null;
    const rule = core.rules.for(t).categoryFor(line.description, line.amount);
    if (rule && known.has(rule.account)) return { account: rule.account, reason: `Approved rule ${rule.rule.document}.` };
    const last = data.past.filter((e: Entry) => e.counterparty?.toLowerCase() === line.description.toLowerCase()).sort((a, b) => b.date.localeCompare(a.date))[0];
    const account = last?.lines.map((l) => l.account).find((a) => !cash.has(a) && known.has(a));
    return account ? { account, reason: `The same name went to this account on ${last!.date}. Please check it.` } : null;
  };
  const view: ReviewView = {
    view: "review", company: company[0]?.name ?? "", period, role: t.role, can_answer: may(t, "answer_question"), can_approve: may({ ...t, agent: null }, "approve"), closed: data.closed,
    accounts: accounts.map(({ code, name }) => ({ code, name: short(name, 60) })),
    questions: open.slice(0, MOST).map((x) => { const l = data.lines.find((b) => b.id === x.bank_line_id); return { id: x.id, question: short(x.question, 300), line: l ? { date: l.date, description: short(l.description), amount: l.amount, currency: l.currency } : null, suggestion: suggest(l, x.suggested_account) }; }),
    requests: requests.slice(0, MOST).map(requestView),
    more: 0, draft: Object.fromEntries(Object.entries(draft).filter(([id]) => open.some((x) => x.id === id)).slice(0, MOST)),
  };
  const size = () => new TextEncoder().encode(JSON.stringify(view)).length;
  while (size() > REVIEW_BUDGET && view.requests.length + view.questions.length > 1) (view.requests.length >= view.questions.length ? view.requests : view.questions).pop();
  view.more = open.length + requests.length - view.questions.length - view.requests.length;
  return view;
}
/** The whole review in words, with the same actions, for apps that show no screens. */
export function reviewText(v: ReviewView): string {
  const name = (code: string) => `${code} ${v.accounts.find((a) => a.code === code)?.name ?? ""}`.trim();
  return [
    `${v.company}, ${v.period}: ${v.closed ? "closed" : "open"}. ${v.questions.length} open questions and ${v.requests.length} requests waiting for a reviewer.${v.more ? ` ${v.more} more are not shown. Answer these first, then ask again.` : ""}`,
    ...v.questions.map((q, i) => `Question ${i + 1} (${q.id}): ${q.question}${q.suggestion ? ` Suggested account: ${name(q.suggestion.account)}. ${q.suggestion.reason}` : " No suggestion."}${v.draft[q.id] ? ` Draft answer saved: ${v.draft[q.id]!.account ?? "no account"} ${v.draft[q.id]!.note}` : ""}`),
    ...v.requests.map((r, i) => `Request ${i + 1} (${r.id}): ${r.what}${r.who ? `, ${r.who}` : ""}. ${r.lines.map((l) => `${name(l.account)} ${l.amount} ${l.currency}`).join("; ")} Why: ${r.reasons.join(" ")}`),
    v.can_answer && v.questions.length ? "To answer a question, use answer_question with its ID." : "",
    v.can_approve && v.requests.length ? "To approve or reject a request, use answer_request with its ID. Approving gives a link, because the person does it on our own page." : v.requests.length ? "This person can't approve. A reviewer or owner must." : "",
  ].filter(Boolean).join("\n");
}

export const DraftInput = z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), items: z.record(z.uuid(), z.object({ account: z.string().max(20).nullable(), note: z.string().max(500) })).refine((x) => Object.keys(x).length <= MOST, `At most ${MOST} answers.`) });
export async function saveDraft(core: Core, tenant: Tenant, input: { period: string; items: Draft }): Promise<number> {
  const t = await recheck(core.db, tenant);
  if (!may(t, "answer_question")) throw new AppError("FORBIDDEN", "A viewer can't answer questions.");
  await core.drafts.put(t, input.period, input.items);
  return Object.keys(input.items).length;
}
