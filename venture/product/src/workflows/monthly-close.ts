// The monthly close as a Cloudflare Workflow. Its ID is built from the company and the month, so starting
// it twice finds the first one. It waits for people with no code running.
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { coreFor } from "../env.ts";
import { closeId } from "./ids.ts";
import { WORKER } from "../worker/conversation.ts";
import { authorityProblem, closePass, deliverReport, noteState, requestSignOff, signOffState } from "./close-steps.ts";

export { closeId };
export interface CloseParams { companyId: string; period: string; correlationId: string }
export type CloseEnd = "closed" | "timed_out" | "stopped" | "not_signed_off";
// How long the close waits for people, and how often it looks again.
const WAIT = "3 days", WAITS = 10, MAX_ROUNDS = 200;

export class MonthlyClose extends WorkflowEntrypoint<Env, CloseParams> {
  override async run(event: WorkflowEvent<CloseParams>, step: WorkflowStep): Promise<{ end: CloseEnd; report: string | null }> {
    const { companyId, period, correlationId } = event.payload;
    if (event.instanceId !== closeId(companyId, period)) throw new Error("This run's ID doesn't match its company and month.");
    const core = () => coreFor(this.env, this.ctx.exports);
    const end = async (state: CloseEnd, text: string) => { await step.do(`end: ${state}`, () => noteState(core(), companyId, period, text)); return { end: state, report: null }; };
    let quiet = 0, attempt = 0;
    const waitForPeople = async (name: string) => {
      try { await step.waitForEvent(name, { type: "changed", timeout: WAIT }); quiet = 0; } catch { quiet++; }
      return quiet < WAITS;
    };
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      const stopped = await step.do(`stop switch ${round}`, async () => await this.ctx.exports.Coordinator.getByName(WORKER).stopped(companyId));
      if (stopped) return end("stopped", `${stopped} Start the close again when work resumes.`);
      // The close runs on the rights of the person who started it. If they lose them, it stops.
      const refused = await step.do(`authority ${round}`, async () => authorityProblem(core(), companyId, period));
      if (refused) return end("stopped", refused);
      const pass = await step.do(`reconcile ${round}`, { retries: { limit: 5, delay: "10 seconds", backoff: "exponential" } }, async () => ({ ...(await closePass(core(), companyId, period, correlationId)) }));
      if (pass.more) continue;
      if (pass.remaining) {
        if (!(await waitForPeople(`wait for people ${round}`))) return end("timed_out", `Nobody answered for a month. ${pass.remaining} bank lines are still open, and the month isn't closed.`);
        continue;
      }
      attempt++;
      const lost = await step.do(`authority for sign-off ${attempt}`, async () => authorityProblem(core(), companyId, period));
      if (lost) return end("stopped", lost);
      const request = await step.do(`ask for sign-off ${attempt}`, async () => ({ ...(await requestSignOff(core(), companyId, period, attempt, correlationId)) }));
      let state = { status: request.status, message: request.message };
      for (let look = 1; state.status === "needs_approval"; look++) {
        const waited = await waitForPeople(`wait for sign-off ${attempt}.${look}`);
        state = await step.do(`sign-off state ${attempt}.${look}`, async () => ({ ...(await signOffState(core(), companyId, request.proposalId!, correlationId)) }));
        if (!waited && state.status === "needs_approval") return end("timed_out", "The reviewer never answered. The month isn't closed.");
      }
      if (state.status === "committed") {
        const { key } = await step.do("deliver the report", async () => ({ ...(await deliverReport(core(), companyId, period, correlationId)) }));
        return { end: "closed", report: key };
      }
      if (state.status === "rejected" || state.status === "expired") return end("not_signed_off", `The reviewer didn't sign off: ${state.message} Fix it, and start the close again.`);
      if (state.status === "invalidated") continue; // the books changed after we asked, so look again and ask with today's facts. Nobody is coming to wake us
      if (!(await waitForPeople(`wait before trying again ${attempt}`))) return end("timed_out", `The month couldn't be closed: ${state.message}`);
    }
    return end("timed_out", "This close went round too many times. A person should look at it.");
  }
}
