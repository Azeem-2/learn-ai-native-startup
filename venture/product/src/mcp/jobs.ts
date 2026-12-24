// The monthly close as an MCP task. The Workflow's own run ID is the task's ID, and it only means something
// together with the caller's company, so another company's ID is simply not found.
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { recheck, type Tenant } from "../core/tenant.ts";
import { closeStatus } from "../tools/index.ts";
import { closeId } from "../workflows/ids.ts";

export const TASKS = "io.modelcontextprotocol/tasks";
const KEEP_MS = 30 * 86_400_000, POLL_MS = 30_000, POLL_WHILE_PEOPLE_DECIDE_MS = 15 * 60_000; // each look wakes the database, and people take days
export const TaskParams = z.looseObject({ taskId: z.string().max(200) });

const END: Record<string, string> = {
  closed: "The month is closed and signed off. The report is ready.", timed_out: "The close ended because nobody answered in time. The month isn't closed.",
  stopped: "The close was stopped. The month isn't closed.", not_signed_off: "The reviewer didn't sign off. The month isn't closed.",
};
/** One answer, used by tasks/get and by the job_status tool, so both always agree. */
export async function jobState(core: Core, tenant: Tenant, taskId: string) {
  const t = await recheck(core.db, tenant), period = /_close_(\d{4}-\d{2})$/.exec(taskId)?.[1];
  const run = period && taskId === closeId(t.companyId, period) ? await core.closeRun(t.companyId, period) : null;
  if (!run) throw new AppError("NOT_FOUND", "There is no such job in this company.");
  const [job] = await core.db.tx(t.companyId, (q) => q("SELECT started_at FROM close_jobs WHERE company_id = $1 AND period = $2", [t.companyId, period]));
  const s = await closeStatus(core, t, period!), note = s.case_file.find((r) => r.topic === "status");
  const status = run.status === "terminated" ? "cancelled" as const : run.status === "errored" ? "failed" as const : run.status === "complete" ? "completed" as const : "working" as const;
  const waiting = [s.open_questions && `${s.open_questions} open questions`, s.waiting_approvals && `${s.waiting_approvals} requests for a reviewer`].filter(Boolean).join(" and ");
  const message = status === "completed" ? END[run.end ?? ""] ?? "The close ended." : status === "failed" ? "The close failed. Nothing was signed off. Start it again." : status === "cancelled" ? "A person stopped this close." : waiting ? `Waiting for people: ${waiting}. Use review_month.` : "Working on it.";
  return { taskId, period: period!, status, message, ok: run.end === "closed", createdAt: (job?.started_at as Date | undefined ?? new Date(0)).toISOString(), lastUpdatedAt: note?.true_at ?? s.as_of, open_questions: s.open_questions, waiting_approvals: s.waiting_approvals };
}
export type JobState = Awaited<ReturnType<typeof jobState>>;
export const jobData = (j: JobState) => ({ job_id: j.taskId, period: j.period, status: j.status, message: j.message, closed: j.ok, open_questions: j.open_questions, waiting_approvals: j.waiting_approvals });

const handle = (j: JobState) => ({ taskId: j.taskId, status: j.status, statusMessage: j.message, createdAt: j.createdAt, lastUpdatedAt: j.lastUpdatedAt, ttlMs: KEEP_MS, pollIntervalMs: j.status === "working" && (j.open_questions || j.waiting_approvals) ? POLL_WHILE_PEOPLE_DECIDE_MS : POLL_MS });
export const started = (j: JobState) => ({ resultType: "task" as const, ...handle(j) });
export function detailed(j: JobState) {
  const base = { resultType: "complete" as const, ...handle(j) };
  if (j.status === "completed") return { ...base, result: { resultType: "complete", content: [{ type: "text", text: j.message }], structuredContent: jobData(j), isError: !j.ok } };
  return j.status === "failed" ? { ...base, error: { code: -32603, message: j.message } } : base;
}
export async function cancelJob(core: Core, tenant: Tenant, taskId: string) {
  const t = await recheck(core.db, tenant), j = await jobState(core, t, taskId);
  if (!may(t, "start_close")) throw new AppError("FORBIDDEN", "A viewer can't stop a close.");
  if (j.status === "working") {
    await core.cancelClose(t.companyId, j.period);
    await core.db.tx(t.companyId, (q) => q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'close.cancelled',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ period: j.period })]));
  }
}
