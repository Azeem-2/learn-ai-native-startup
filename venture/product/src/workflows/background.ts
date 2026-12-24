// Two more Workflows: reading a new document into the search, and the weekly learning run. Each step is saved, so
// a crash picks up where it stopped.
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { coreFor, modelsFor } from "../env.ts";
import { systemTenant } from "../core/tenant.ts";
import { dream, gate } from "../learning/learning.ts";
import { requireProcess } from "../platform/registry.ts";
import { ingest } from "../search/documents.ts";

const RETRY = { retries: { limit: 5, delay: "10 seconds", backoff: "exponential" } } as const;
import { dreamId, ingestId, type DreamParams, type IngestParams } from "./ids.ts";

export class Ingest extends WorkflowEntrypoint<Env, IngestParams> {
  override async run(event: WorkflowEvent<IngestParams>, step: WorkflowStep): Promise<{ passages: number }> {
    const { companyId, documentId } = event.payload;
    if (event.instanceId !== ingestId(event.payload)) throw new Error("This run's ID doesn't match its company and document.");
    return step.do("read and index", RETRY, async () => ({ ...(await ingest(coreFor(this.env, this.ctx.exports), companyId, documentId)) }));
  }
}

export class Dream extends WorkflowEntrypoint<Env, DreamParams> {
  override async run(event: WorkflowEvent<DreamParams>, step: WorkflowStep): Promise<{ stopped: string | null; proposed: number; passed: number }> {
    const { companyId, week } = event.payload;
    if (event.instanceId !== dreamId(event.payload)) throw new Error("This run's ID doesn't match its company and week.");
    requireProcess("learner", "dream");
    const core = () => coreFor(this.env, this.ctx.exports), me = () => systemTenant(core().db, companyId, "dream");
    const d = await step.do("draft lessons", RETRY, async () => ({ ...(await dream(core(), modelsFor(this.env), await me(), week)) }));
    if (d.stopped || !d.proposed) return { ...d, passed: 0 };
    const g = await step.do("test them", RETRY, async () => ({ ...(await gate(core(), modelsFor(this.env), await me(), week)) }));
    return { ...d, passed: g.passed };
  }
}
