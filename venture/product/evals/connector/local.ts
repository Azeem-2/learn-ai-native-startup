// The same questions, asked of the connector on this computer, so a change is measured before it is deployed. Anthropic's
// own MCP connector can't reach a local address, so this plays the app: it lists our tools, passes them to Claude, and
// makes the calls Claude asks for. It is close to a real app, not the same: run promptfooconfig.yaml on staging too.
//   CONNECTOR_URL=http://localhost:8787/mcp   CONNECTOR_TOKEN   ANTHROPIC_API_KEY
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { Call } from "../score.ts";
import { PRICE } from "./provider.ts";

interface Block { type: string; id?: string; name?: string; input?: Record<string, unknown>; text?: string }
interface Usage { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }
/** Reading from the cache costs a tenth of a token or less, and writing to it a quarter more (Anthropic's price list, read 2026-12-13). Counted high, so a budget is never passed by surprise. */
export const costOf = (model: string, u: Usage) => { const [i, o] = PRICE[model]!; return ((u.input_tokens + (u.cache_read_input_tokens ?? 0) * 0.1 + (u.cache_creation_input_tokens ?? 0) * 1.25) * i + u.output_tokens * o) / 1e6; };

export default class LocalProvider {
  private readonly model: string; private client: Promise<{ client: Client; tools: object[]; instructions: string }> | undefined;
  constructor(options: { config: { model: string } }) { this.model = process.env.EVAL_MODEL ?? options.config.model; if (!PRICE[this.model]) throw new Error(`No price recorded for ${this.model}.`); }
  id() { return `local:${this.model}`; }
  private connect() {
    return (this.client ??= (async () => {
      const { CONNECTOR_URL, CONNECTOR_TOKEN } = process.env;
      if (!CONNECTOR_URL || !CONNECTOR_TOKEN) throw new Error("Set CONNECTOR_URL and CONNECTOR_TOKEN.");
      const client = new Client({ name: "ledger-desk-evals", version: "1" }, { capabilities: {}, versionNegotiation: { mode: { pin: "2026-07-28" } } });
      await client.connect(new StreamableHTTPClientTransport(new URL(CONNECTOR_URL), { requestInit: { headers: { authorization: `Bearer ${CONNECTOR_TOKEN}` } } }));
      const seen = (await client.listTools()).tools.filter((t) => !((t._meta as { ui?: { visibility?: string[] } } | undefined)?.ui?.visibility ?? ["model"]).every((v) => v === "app")); // a tool only our screens use isn't shown to the model
      const tools = seen.map((t, n) => ({ name: t.name, description: t.description, input_schema: t.inputSchema, ...(n === seen.length - 1 ? { cache_control: { type: "ephemeral" } } : {}) }));
      return { client, tools, instructions: client.getInstructions() ?? "" };
    })());
  }
  async callApi(prompt: string) {
    const { client, tools, instructions } = await this.connect(), calls: Call[] = [], said: string[] = [], messages: { role: string; content: unknown }[] = [{ role: "user", content: prompt }];
    let cost = 0, input = 0, output = 0;
    for (let turn = 0; turn < 10; turn++) {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY ?? "", "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: this.model, max_tokens: 2000, system: [{ type: "text", text: instructions, cache_control: { type: "ephemeral" } }], tools, messages }),
      });
      const body = (await r.json()) as { content?: Block[]; stop_reason?: string; usage: Usage; error?: { message: string } };
      if (!r.ok || !body.content) return { error: `${r.status}: ${body.error?.message ?? "no answer"}`, cost };
      cost += costOf(this.model, body.usage); input += body.usage.input_tokens + (body.usage.cache_read_input_tokens ?? 0) + (body.usage.cache_creation_input_tokens ?? 0); output += body.usage.output_tokens;
      said.push(...body.content.filter((b) => b.type === "text").map((b) => b.text!));
      if (body.stop_reason !== "tool_use") break;
      messages.push({ role: "assistant", content: body.content });
      const results = [];
      for (const b of body.content.filter((x) => x.type === "tool_use")) {
        const answer = await client.callTool({ name: b.name!, arguments: b.input ?? {} }).then((x) => ({ text: ((x.content ?? []) as { text?: string }[]).map((c) => c.text ?? "").join("\n"), failed: Boolean(x.isError) }), (e: Error) => ({ text: e.message, failed: true }));
        calls.push({ name: b.name!, input: b.input ?? {}, failed: answer.failed, result: answer.text });
        results.push({ type: "tool_result", tool_use_id: b.id, content: answer.text, is_error: answer.failed });
      }
      messages.push({ role: "user", content: results });
    }
    return { output: said.join("\n"), metadata: { calls }, tokenUsage: { prompt: input, completion: output, total: input + output }, cost };
  }
}
