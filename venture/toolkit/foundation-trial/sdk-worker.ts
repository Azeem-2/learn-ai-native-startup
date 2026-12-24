// The same worker on the OpenAI Agents SDK, as its documentation shows it, with no durability added.
import { DurableObject } from "cloudflare:workers";
import { Agent, run, setTracingDisabled, tool, Usage, type Model } from "@openai/agents";
import { next, script } from "./script.ts";
import { description, INSTRUCTIONS, spending, SpendingInput } from "./tool.ts";

setTracingDisabled(true); // tracing would send what was said to OpenAI
let n = 0;
const model: Model = { // the only line to change for another model
  async getResponse(request) {
    const step = await next({ system: request.systemInstructions, messages: request.input, tools: request.tools });
    const output = "say" in step
      ? [{ type: "message" as const, role: "assistant" as const, status: "completed" as const, content: [{ type: "output_text" as const, text: step.say }] }]
      : [{ type: "function_call" as const, callId: `call-${++n}`, name: "spending", status: "completed" as const, arguments: JSON.stringify(step.call) }];
    return { usage: new Usage(), output };
  },
  getStreamedResponse() { throw new Error("Not used."); },
};
const agent = new Agent({
  name: "spending", instructions: INSTRUCTIONS, model,
  tools: [tool({ name: "spending", description, parameters: SpendingInput, execute: async (input) => { script.toolRuns++; return spending(input); } })],
});
export class SdkWorker extends DurableObject {
  private readonly running = new Map<string, Promise<string>>();
  async ask(id: string, question: string): Promise<void> {
    const answer = run(agent, question, { maxTurns: 6 }).then((r) => String(r.finalOutput));
    answer.catch(() => undefined);
    this.running.set(id, answer);
  }
  async answer(id: string): Promise<string | null> { return (await this.running.get(id)) ?? null; }
  crash() { this.ctx.abort("the server died"); }
}
