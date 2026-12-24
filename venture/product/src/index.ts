// Ledger Desk: one Worker, one core, two faces. Routes, queue messages and schedules start here.
import { safeError } from "./core/log.ts";
import { handleMessage, remind, type InboundMessage } from "./channels/whatsapp.ts";
import { atDesk } from "./desk.ts";
import { coreFor, email, isOn, modelsFor } from "./env.ts";
import { founderBrief } from "./ops/brief.ts";
import { resetSandbox } from "./ops/sandbox.ts";
import { triage } from "./support/feedback.ts";
import { sendWebhook, webhookJobs, type WebhookJob } from "./api/webhooks.ts";
import { acceptResult, chargeResults } from "./billing/billing.ts";
import { reseal } from "./ops/reseal.ts";
import { operatorFor } from "./ops/stores.ts";
import { daily, week, weekly } from "./ops/daily.ts";
import { dreamId } from "./workflows/ids.ts";
import { serve, whatsApp } from "./serve.ts";
import { conversationName, WORKER } from "./worker/conversation.ts";
import { acceptOnce, companiesWithWork, forEachCompany, publishOutbox, startDueCloses, type OutEvent } from "./workflows/events.ts";
import type { Core } from "./core/app.ts";
import { createApprovalLink, wakeFor } from "./core/approvals.ts";
import { systemTenant } from "./core/tenant.ts";

export { Desk } from "./desk.ts";
export { Conversation } from "./worker/conversation.ts";
export { Coordinator } from "./worker/coordinator.ts";
export { ReviewDraft } from "./worker/review-draft.ts";
export { MonthlyClose } from "./workflows/monthly-close.ts";
export { Dream, Ingest } from "./workflows/background.ts";
export { PrivacyFilter } from "./privacy/container.ts";

export type Job = { kind: "event"; event: OutEvent } | { kind: "whatsapp"; message: InboundMessage } | WebhookJob;

/** Email to us. With no address set, it goes to the log by its subject only. */
const tellFounder = (env: Env) => async (subject: string, text: string) => {
  if (isOn(env.FOUNDER_EMAIL)) await email(env, env.FOUNDER_EMAIL, subject, text);
  else console.warn(JSON.stringify({ event: "founder.no_address", subject }));
};

/** Tells people what an event means to them. Each event gets here once. */
async function deliver(env: Env, core: Core, e: OutEvent) {
  if (e.topic.endsWith(".outcome_unknown")) return console.error(JSON.stringify({ alert: "outcome_unknown", companyId: e.companyId, proposalId: e.body.proposalId })); // a person looks at it
  if (e.topic === "feedback.received") return void (await triage(core, modelsFor(env), e.companyId, e.body.feedbackId as string, tellFounder(env)));
  if (e.topic === "billing.person_needed") return void (await tellFounder(env)("A customer left, and we may owe them money", `Company ${e.companyId}: ${e.body.what === "refund_failed" ? "the payment company refused to refund their first month" : "they may still have credit with us"}. Runbook 6 says what to do.`));
  const hooks = await webhookJobs(core, e);
  if (hooks.length) await env.JOBS.sendBatch(hooks.map((body) => ({ body })));
  if (e.topic === "close_period.committed" && (await acceptResult(core, e.companyId, e.body.proposalId as string))) await chargeResults(core, e.companyId);
  if (e.topic !== "approval.requested" && e.topic !== "approvals.waiting") return;
  const { reviewerId, proposalId, period, count } = e.body as { reviewerId: string; proposalId?: string; period?: string; count?: number };
  let what = `${count} entries for ${period} need your approval`, link = `${core.baseUrl}/app`;
  if (proposalId) {
    const t = await systemTenant(core.db, e.companyId, "notify", e.correlationId);
    if ((await core.door.status(t, proposalId)).status !== "needs_approval") return; // answered meanwhile
    what = "Something needs your approval"; link = await createApprovalLink(core, t, proposalId, reviewerId);
  }
  const [who] = await core.db.tx(e.companyId, (q) => q("SELECT email FROM member_contacts WHERE company_id = $1 AND user_id = $2", [e.companyId, reviewerId]));
  if (who) await email(env, who.email, `${what} in Ledger Desk`, `Open this link and sign in to see it and answer: ${link}${proposalId ? "\n\nThe link is only for you, and it expires." : ""}`);
  const wa = whatsApp(env);
  if (wa) await remind(core, wa, e.companyId, reviewerId, `${what}. Open the link and sign in: ${link}\nA reply here doesn't approve anything.`).catch((error) => console.error(JSON.stringify({ event: "whatsapp.reminder_failed", message: safeError(error) })));
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    if (env.WORK_IN === "object" && new URL(request.url).pathname !== "/healthz") return atDesk(request, ctx.exports);
    return serve(request, env, ctx.exports);
  },

  async queue(batch, env, ctx): Promise<void> {
    if (batch.queue.endsWith("-dead")) { // eight tries failed. A person has to look, so say it loudly, with IDs and no contents
      for (const { body, id } of batch.messages) { const job = body as Job; console.error(JSON.stringify({ alert: "job.gave_up", kind: job.kind, message: id, companyId: job.kind === "event" ? job.event.companyId : job.kind === "webhook" ? job.companyId : null, topic: job.kind === "event" ? job.event.topic : null, event: job.kind === "event" ? job.event.id : null })); }
      const dead = batch.messages.filter((m) => (m.body as Job).kind !== "webhook").length; // a customer's broken address is theirs to fix
      if (dead) await tellFounder(env)("Some work was given up on", `${dead} jobs failed eight times. Look for "job.gave_up" in the logs, then runbook 4.`).catch((error) => console.error(JSON.stringify({ event: "founder.not_told", message: safeError(error) })));
      return batch.ackAll();
    }
    const core = coreFor(env, ctx.exports);
    for (const item of batch.messages) {
      try {
        const job = item.body as Job;
        if (job.kind === "event") await acceptOnce(core.db, job.event.companyId, "outbox", job.event.id, async () => (await deliver(env, core, job.event), true));
        else if (job.kind === "webhook") await sendWebhook(core, job);
        else {
          const settings = whatsApp(env);
          if (settings) await handleMessage({
            core, settings,
            converse: async (m) => {
              const conversation = ctx.exports.Conversation.getByName(conversationName(m.companyId, m.userId, "whatsapp"));
              const got = await conversation.receive(m);
              return "refused" in got ? got.refused : conversation.reply(got.operationId);
            },
            inviteOnce: async (hash, id) => await ctx.exports.Coordinator.getByName(WORKER).lock(`invite:${hash}`, id, 24 * 3600_000),
          }, job.message);
        }
        item.ack();
      } catch (error) {
        console.error(JSON.stringify({ event: "job.failed", kind: (item.body as Job).kind, attempts: item.attempts, message: safeError(error) }));
        item.retry({ delaySeconds: Math.min(600, 10 * 2 ** item.attempts) });
      }
    }
  },

  async scheduled(controller, env, ctx): Promise<void> {
    const core = coreFor(env, ctx.exports);
    if (OFTEN.includes(controller.cron)) await forEachCompany(core.db, async (companyId) => {
      await publishOutbox(core.db, companyId, async (events) => void (await env.JOBS.sendBatch(events.map((event) => ({ body: { kind: "event", event } satisfies Job })))));
      await core.door.reconcile(companyId, undefined, (payload) => wakeFor(core, companyId, payload));
    }, await companiesWithWork(core.db));
    if (controller.cron === MONTHLY) await forEachCompany(core.db, (companyId) => startDueCloses(core, companyId, new Date(controller.scheduledTime)));
    if (controller.cron === DAILY) await forEachCompany(core.db, async (companyId) => {
      await daily(core, companyId, new Date(controller.scheduledTime), (to, subject, text) => email(env, to, subject, text),
        async (userId, before) => await ctx.exports.Conversation.getByName(conversationName(companyId, userId, "whatsapp")).forgetIfIdle(before));
      const { stores } = operatorFor(env, ctx.exports);
      await resetSandbox(core, stores, companyId, new Date(controller.scheduledTime));
      const { moved, left } = await reseal(core, stores.signIn, companyId); // does nothing unless the signing key was changed
      if (moved || left) console.log(JSON.stringify({ event: "keys.resealed", companyId, moved, left }));
    });
    if (controller.cron === WEEKLY) {
      try {
        const brief = await founderBrief(core, new Date(controller.scheduledTime));
        if (brief) await tellFounder(env)("Your week at Ledger Desk", brief);
      } catch (error) { console.error(JSON.stringify({ event: "brief.failed", message: safeError(error) })); } // never stops what follows
    }
    if (controller.cron === WEEKLY) await forEachCompany(core.db, async (companyId) => {
      if (!(await weekly(core, companyId))) return;
      const params = { companyId, week: week(new Date(controller.scheduledTime)) };
      await env.DREAM.create({ id: dreamId(params), params }).catch(async (error) => { await env.DREAM.get(dreamId(params)).catch(() => { throw error; }); }); // already running is fine
    });
  },
} satisfies ExportedHandler<Env, Job>;

export const OFTEN = ["* * * * *", "*/15 * * * *"]; // production, staging
export const DAILY = "30 3 * * *";
export const WEEKLY = "0 5 * * 1";
export const MONTHLY = "0 6 2 * *"; // the 2nd, so the bank's last lines have arrived. The founder's choice
