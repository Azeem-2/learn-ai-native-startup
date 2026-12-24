// What the monthly close does, as plain functions. The Workflow in monthly-close.ts saves each result,
// retries and waits. Nothing here asks a model: rules decide, and people answer the rest.
import type { Core } from "../core/app.ts";
import { fromUnits, magnitude, negate, toUnits } from "../core/money.ts";
import { may } from "../core/roles.ts";
import { canonical } from "../core/hash.ts";
import { resolveTenant, systemTenant } from "../core/tenant.ts";
import { gather, reports } from "../accounting/closing.ts";
import { daysApart, methodOf } from "../accounting/controls.ts";
import { bankOf, periodRange, type BankLine } from "../dsor/port.ts";
import { addRecord, closeMatter, openMatter, updateTopic } from "../ssor/case-file.ts";
import { askBooks } from "../tools/books.ts";
import { saveQuestion, sendAllForApproval, sendForApproval } from "../tools/index.ts";

export interface PassResult { posted: number; matched: number; waiting: number; questions: number; remaining: number; more: boolean }
const JOB = "monthly-close";
const plain = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
const shift = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

const BATCH = 100; // lines worked on in one step, so a step stays short and a crash repeats little
/** Goes once through every bank line with no entry. Running it again after a crash repeats nothing. */
export async function closePass(core: Core, companyId: string, period: string, correlationId: string): Promise<PassResult> {
  const t = await systemTenant(core.db, companyId, JOB, correlationId), range = periodRange(period), matter = closeMatter(period);
  await core.db.tx(companyId, (q) => openMatter(q, companyId, matter, JOB));
  const { data } = await core.door.read(t, "list_bank_lines", async (p, me) => ({
    lines: (await p.listBankLines(me, range)).filter((l) => !l.entryId), accounts: await p.listAccounts(me),
    entries: await p.listEntries(me, { from: shift(range.from, -60), to: shift(range.to, 60) }),
  }));
  const before = await core.db.tx(companyId, async (q) => ({
    questions: await q("SELECT bank_line_id, answer, answered_at, suggested_account FROM questions WHERE company_id = $1 AND period = $2 AND bank_line_id IS NOT NULL", [companyId, period]),
    requests: await q("SELECT resource, state, result, created_at FROM proposals WHERE company_id = $1 AND resource LIKE 'bank-line:%' AND state <> 'COMMITTED' ORDER BY created_at", [companyId]),
  }));
  const out: PassResult = { posted: 0, matched: 0, waiting: 0, questions: 0, remaining: 0, more: false };
  let worked = 0;
  const taken = new Set(data.entries.filter((e) => e.bankLineId).map((e) => e.id));

  for (const line of data.lines) {
    const mine = before.requests.filter((r) => r.resource === `bank-line:${line.id}`);
    if (mine.some((r) => ["CLAIMED", "PENDING_APPROVAL", "EXECUTING", "OUTCOME_UNKNOWN"].includes(r.state))) { out.waiting++; continue; }
    const question = before.questions.find((x) => x.bank_line_id === line.id);
    // A reviewer said no, or it couldn't be done: ask the owner, with the reason, once for each refusal. A request that only went
    // stale or ran out of time is nobody's "no", so below it is asked for again with today's facts. As a question, its answer would book it twice.
    const refused = ["EXPIRED", "INVALIDATED"].includes(mine.at(-1)?.state) ? undefined : mine.at(-1);
    if (refused && (!question || (question.answer != null && question.answered_at < refused.created_at))) { await ask(core, t, period, line, `Not approved: ${refused.result?.message ?? "no reason given"}`); out.questions++; continue; }
    if (question && question.answer == null) { out.questions++; continue; }

    if (++worked > BATCH) { out.more = true; break; }
    const key = `close:${line.id}:${mine.length}`;
    const bank = bankOf(data.accounts, line)!, rules = core.rules.for(t), window = rules.matchWindow(methodOf(`${line.description} ${line.reference ?? ""}`));
    const fits = data.entries.filter((e) => !taken.has(e.id) && e.lines.some((l) => l.account === bank && l.amount === line.amount && l.currency === line.currency) && daysApart(e.date, line.date, window?.working ?? false) <= (window?.days ?? (t.pack ? 45 : 31)));
    // The same rent every month: several fit, and one of them has this very day and name. Two such entries stay a question.
    const exact = fits.filter((e) => e.date === line.date && plain(e.counterparty ?? "") === plain(line.description)), same = exact.length === 1 ? exact : fits;
    if (same.length === 1 && !question?.suggested_account) {
      taken.add(same[0]!.id);
      const r = await core.door.command(t, "match_bank_line", { bankLineId: line.id, entryId: same[0]!.id }, key);
      if (r.status === "committed") out.matched++;
      else if (r.status === "needs_approval") out.waiting++;
      else { await ask(core, t, period, line, "message" in r ? r.message : "It could not be matched."); out.questions++; }
      continue;
    }
    if (same.length > 1 && !question?.suggested_account) { await ask(core, t, period, line, `${same.length} entries in the books show the same money.`); out.questions++; continue; }

    const rule = rules.categoryFor(line.description, line.amount), account = question?.suggested_account ?? rule?.account;
    if (!account) { await ask(core, t, period, line, question ? "The answer didn't name an account." : undefined); out.questions++; continue; }
    const r = await core.door.command(t, "post_entry", {
      date: line.date, memo: line.description, counterparty: line.description, bankLineId: line.id, rule: question?.suggested_account ? null : rule!.rule,
      lines: [{ account, amount: negate(line.amount), currency: line.currency }, { account: bank, amount: line.amount, currency: line.currency }],
    }, key);
    if (r.status === "committed") {
      out.posted++;
      await core.db.tx(companyId, (q) => addRecord(q, companyId, matter, { kind: "episode", topic: `bank-line:${line.id}`, text: `Posted ${line.amount} ${line.currency} to account ${account}.`, source: { from: "system", name: "door" }, rules: r.rules, evidence: [r.proposalId] }));
    } else if (r.status === "needs_approval") out.waiting++;
    else if (r.status === "outcome_unknown") out.waiting++;
    else { await ask(core, t, period, line, "message" in r ? r.message : "It could not be posted."); out.questions++; }
  }
  await sendAllForApproval(core, t, period);
  out.remaining = data.lines.length - out.posted - out.matched;
  if (out.more) return out; // the counts are only right once every line had its turn
  await core.db.tx(companyId, (q) => updateTopic(q, companyId, matter, { kind: "claim", topic: "status", source: { from: "system", name: JOB },
    text: out.remaining ? `When the close last looked, ${out.remaining} bank line${out.remaining === 1 ? "" : "s"} had no entry: ${out.questions} needed the owner, ${out.waiting} needed a reviewer.` : "Every bank line has an entry. Ready for sign-off." }));
  if (out.remaining) await announce(core, companyId, "close.waiting_for_you", { period, questions: out.questions, requests: out.waiting }, correlationId);
  return out;
}
const ask = (core: Core, t: Awaited<ReturnType<typeof systemTenant>>, period: string, l: BankLine, reason?: string) =>
  saveQuestion(core, t, { period, bankLineId: l.id, by: JOB, ...(reason ? { reason } : {}), question: `What was ${fromUnits(magnitude(l.amount))} ${l.currency} ${toUnits(l.amount) < 0n ? "to" : "from"} "${l.description}" on ${l.date}?${reason ? ` (${reason})` : ""}` });

/** Why the person who started this close may no longer run it, or null. Read from the database each time. */
export async function authorityProblem(core: Core, companyId: string, period: string): Promise<string | null> {
  const [job] = await core.db.tx(companyId, (q) => q("SELECT started_by FROM close_jobs WHERE company_id = $1 AND period = $2", [companyId, period]));
  const who = job?.started_by as string | undefined;
  if (!who) return "Nobody is recorded as starting this close. Start it again.";
  const t = await (who.startsWith("system:") ? systemTenant(core.db, companyId, who.slice(7)) : resolveTenant(core.db, { userId: who, companyId, door: "workflow" })).catch(() => null);
  return t && may(t, "start_close") ? null : "The person who started this close has left the company or no longer has the role for it. A reviewer can start it again.";
}
/** Tells subscribed apps that people are needed. Sent once for each change, with counts and no contents. */
async function announce(core: Core, companyId: string, topic: "close.waiting_for_you" | "close.ready_to_approve", body: { period: string; [k: string]: unknown }, correlationId: string) {
  await core.db.tx(companyId, async (q) => {
    const [last] = await q("SELECT body FROM outbox WHERE company_id = $1 AND topic = $2 AND body->>'period' = $3 ORDER BY created_at DESC LIMIT 1", [companyId, topic, body.period]);
    if (canonical(last?.body ?? null) !== canonical(body)) await q("INSERT INTO outbox (company_id, topic, body, correlation_id) VALUES ($1,$2,$3,$4)", [companyId, topic, JSON.stringify(body), correlationId]);
  });
}

/** Which closing of this month it is: 1, and one more for each time it was opened again. */
const closing = async (core: Core, companyId: string, period: string) => ((await core.db.tx(companyId, (q) => q<{ n: number }>("SELECT count(*)::int AS n FROM period_reopenings WHERE company_id = $1 AND period = $2", [companyId, period])))[0]!.n + 1);
/** Asks for the sign-off. The decision goes in the case file before the request is made. */
export async function requestSignOff(core: Core, companyId: string, period: string, attempt: number, correlationId: string): Promise<{ status: string; proposalId: string | null; message: string }> {
  const t = await systemTenant(core.db, companyId, JOB, correlationId);
  await core.db.tx(companyId, (q) => updateTopic(q, companyId, closeMatter(period), { kind: "decision", topic: "sign-off", text: "Ask the reviewer to sign off the month.", source: { from: "system", name: JOB } }));
  const version = await closing(core, companyId, period); // a month opened again needs a new signature. With the old key, the door would answer with the first one
  // A restarted close counts attempts from 1 again. A sign-off that was refused or ran out must not answer for the new one.
  const [ended] = await core.db.tx(companyId, (q) => q<{ n: number }>("SELECT count(*)::int AS n FROM proposals WHERE company_id = $1 AND resource = $2 AND state IN ('REJECTED','EXPIRED')", [companyId, `period:${period}`]));
  const r = await core.door.command(t, "close_period", { period }, `close:${period}:signoff:${attempt}${version > 1 ? `:v${version}` : ""}${ended!.n ? `:r${ended!.n}` : ""}`);
  if (r.status === "needs_approval") { await sendForApproval(core, t, r.proposalId); await announce(core, companyId, "close.ready_to_approve", { period, request_id: r.proposalId }, correlationId); }
  if (r.status === "denied") await noteState(core, companyId, period, r.message); // people read why here
  return { status: r.status, proposalId: r.proposalId, message: r.status === "denied" ? r.message : "" };
}
export async function signOffState(core: Core, companyId: string, proposalId: string, correlationId: string): Promise<{ status: string; message: string }> {
  const r = await core.door.status(await systemTenant(core.db, companyId, JOB, correlationId), proposalId);
  return { status: r.status, message: "message" in r ? r.message : "" };
}
export async function noteState(core: Core, companyId: string, period: string, text: string) {
  await core.db.tx(companyId, async (q) => { await openMatter(q, companyId, closeMatter(period), JOB); await updateTopic(q, companyId, closeMatter(period), { kind: "claim", topic: "status", text, source: { from: "system", name: JOB } }); });
}
/** Writes the month's report from the books, saves it for the company and announces it once. */
export async function deliverReport(core: Core, companyId: string, period: string, correlationId: string): Promise<{ key: string }> {
  const t = await systemTenant(core.db, companyId, JOB, correlationId), range = periodRange(period);
  const [income, spending, profit] = await Promise.all((["income", "spending", "profit"] as const).map((measure) => askBooks(core, t, { measure, ...range, group_by: "account" })));
  const report = { period, as_of: profit!.as_of, source: profit!.source, income, spending, profit, note: "Accounts only the owner can see are left out of this file. The owner sees them by asking the books." };
  const key = `company/${companyId}/reports/${period}.json`, version = await closing(core, companyId, period);
  if (version > 1) { // the month was opened again. What the customer had before stays
    const before = `company/${companyId}/reports/${period}-v${version - 1}.json`, old = await core.files.get(key);
    if (old && !(await core.files.get(before))) await core.files.put(before, old.body, old.contentType);
  }
  if (t.pack) { // the whole package, as the owner may read it. Once for each time the month closed
    const full = `company/${companyId}/accounts/${period}-v${version}.json`;
    if (!(await core.files.get(full))) {
      const { data } = await core.door.read(t, "close_report", async (port, me) => reports(await gather({ t: me, port, q: (w) => core.db.tx(companyId, w) }, period), false));
      await core.files.put(full, new TextEncoder().encode(JSON.stringify(data, null, 2)), "application/json");
    }
  }
  await core.files.put(key, new TextEncoder().encode(JSON.stringify(report, null, 2)), "application/json");
  await core.db.tx(companyId, async (q) => {
    const [sent] = await q("SELECT 1 FROM outbox WHERE company_id = $1 AND topic = 'close.report_ready' AND body->>'period' = $2 AND coalesce((body->>'version')::int, 1) = $3", [companyId, period, version]);
    if (!sent) await q("INSERT INTO outbox (company_id, topic, body, correlation_id) VALUES ($1,'close.report_ready',$2,$3)", [companyId, JSON.stringify({ period, key, ...(version > 1 ? { version } : {}) }), correlationId]);
  });
  await noteState(core, companyId, period, "Closed and signed off. The report is ready.");
  return { key };
}
