// The worker on Pi Durable: each step is saved, so it carries on after a crash.
import { DurableObject } from "cloudflare:workers";
import { Harness, createRegistry } from "@earendil-works/pi-durable";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { Lifecycle } from "agents/lifecycle";
import { PiHarness } from "agents/harness/pi";
import { z } from "zod";
import { next, script } from "./script.ts";
import { description, INSTRUCTIONS, spending, SpendingInput } from "./tool.ts";

const MODEL = { provider: "scripted", id: "scripted" }; // the only line to change for another model
function models() {
  const faux = fauxProvider({ provider: MODEL.provider, models: [{ id: MODEL.id, input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }] });
  faux.setResponses(Array.from({ length: 20 }, () => async (context: unknown) => {
    const step = await next(context);
    return "say" in step ? fauxAssistantMessage(fauxText(step.say)) : fauxAssistantMessage(fauxToolCall("spending", step.call), { stopReason: "toolUse" });
  }));
  const all = createModels();
  all.setProvider(faux.provider);
  return all;
}
export class PiWorker extends DurableObject {
  private readonly registry = createRegistry();
  private readonly pi = new PiHarness({
    harness: ({ storage, context, instrument }) => {
      this.registry.install({
        name: "spending", sections: [{ key: "job", tag: false, render: () => INSTRUCTIONS }],
        tools: [{ name: "spending", description, parameters: z.toJSONSchema(SpendingInput) as never, replay: "safe" as const,
          execute: async (args: unknown) => { script.toolRuns++; return { output: [{ type: "text" as const, text: spending(SpendingInput.parse(args)) }] }; } }],
      });
      return Harness.open(storage, instrument({ models: models(), registry: this.registry }), context);
    },
    defaults: { model: MODEL as never, maxTurns: 6 },
  });
  readonly lifecycle = Lifecycle.install(this).use(this.pi);
  async ask(id: string, question: string): Promise<void> { await this.pi.submit(question, { operationId: id }); }
  async answer(id: string): Promise<string | null> {
    const r = (await this.pi.wait(id)) as { status: string; text?: string };
    return r.text?.trim() || null;
  }
  crash() { this.ctx.abort("the server died"); }
}
