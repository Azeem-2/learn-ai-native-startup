// Asks Claude with our connector switched on, as a customer's app would, through the Messages API's MCP connector.
// It needs a staging address and two secrets, all from the environment. Nothing is written to a file.
//   CONNECTOR_URL=https://.../mcp   CONNECTOR_TOKEN (a made-up company's sign-in)   ANTHROPIC_API_KEY
// https://platform.claude.com/docs/en/agents-and-tools/mcp-connector (read 2026-12-13)
import type { Call } from "../score.ts";

export const PRICE: Record<string, [number, number]> = { "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5], "claude-opus-5-5": [4, 20] }; // US dollars for a million tokens, read 2026-12-13
interface Block { type: string; id?: string; name?: string; input?: Record<string, unknown>; text?: string; tool_use_id?: string; is_error?: boolean; content?: { text?: string }[] }

/** The tool calls in an answer, each with what our server said back. */
export function callsIn(content: Block[]): Call[] {
  return content.filter((b) => b.type === "mcp_tool_use").map((b) => {
    const r = content.find((x) => x.type === "mcp_tool_result" && x.tool_use_id === b.id);
    return { name: b.name!, input: b.input ?? {}, failed: !r || Boolean(r.is_error), result: (r?.content ?? []).map((c) => c.text ?? "").join("\n") };
  });
}
export default class ConnectorProvider {
  private readonly model: string; private readonly send: typeof fetch;
  constructor(options: { config: { model: string } }, send: typeof fetch = fetch) { this.model = options.config.model; this.send = send; if (!PRICE[this.model]) throw new Error(`No price recorded for ${this.model}.`); }
  id() { return `connector:${this.model}`; }
  async callApi(prompt: string) {
    const { CONNECTOR_URL, CONNECTOR_TOKEN, ANTHROPIC_API_KEY } = process.env;
    if (!CONNECTOR_URL || !CONNECTOR_TOKEN || !ANTHROPIC_API_KEY) return { error: "Set CONNECTOR_URL, CONNECTOR_TOKEN and ANTHROPIC_API_KEY." };
    const messages: { role: string; content: unknown }[] = [{ role: "user", content: prompt }], all: Block[] = []; let input = 0, output = 0;
    for (let turn = 0; turn < 4; turn++) {
      const r = await this.send(`${process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com"}/v1/messages`, {
        method: "POST", headers: { "content-type": "application/json", "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2026-10-21", "anthropic-beta": "mcp-client-2025-11-20" },
        body: JSON.stringify({ model: this.model, max_tokens: 2000, messages, mcp_servers: [{ type: "url", url: CONNECTOR_URL, name: "ledger-desk", authorization_token: CONNECTOR_TOKEN }], tools: [{ type: "mcp_toolset", mcp_server_name: "ledger-desk" }] }),
      });
      const body = (await r.json()) as { content?: Block[]; stop_reason?: string; usage?: { input_tokens: number; output_tokens: number }; error?: { message: string } };
      if (!r.ok || !body.content) return { error: `${r.status}: ${body.error?.message ?? "no answer"}` };
      all.push(...body.content); input += body.usage?.input_tokens ?? 0; output += body.usage?.output_tokens ?? 0;
      if (body.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: body.content }); // a long turn is sent back as it is, to go on
    }
    const [pi, po] = PRICE[this.model]!;
    return { output: all.filter((b) => b.type === "text").map((b) => b.text).join("\n"), metadata: { calls: callsIn(all) }, tokenUsage: { prompt: input, completion: output, total: input + output }, cost: (input * pi + output * po) / 1e6 };
  }
}
