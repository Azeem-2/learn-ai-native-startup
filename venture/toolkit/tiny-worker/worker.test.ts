import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { costUsd } from "./prices.ts";
import { runWorker, type ModelReply } from "./worker.ts";

// A real recording is used once run.ts has made one. Until then, the hand-written one is.
const file = existsSync("fixtures/recorded-run.json") ? "fixtures/recorded-run.json" : "fixtures/synthetic-run.json";
const { replies } = JSON.parse(readFileSync(file, "utf8")) as { replies: ModelReply[] };
const recorded = () => { const queue = [...replies]; return vi.fn(async () => queue.shift()!); };
const asksAgain = (tokens = 10): ModelReply => ({ stop_reason: "tool_use", usage: { input_tokens: tokens, output_tokens: 1 }, content: [{ type: "tool_use", id: "t", name: "lookupCategories", input: {} }] });
const model = "claude-sonnet-5-5" as const;

describe("the tiny worker", () => {
  it("looks the categories up, then stops on the model's answer", async () => {
    const call = recorded();
    const run = await runWorker("METRO FLOUR SUPPLY 4,250.00 DR", call, { model });
    expect(run.stoppedBecause).toBe("answered");
    expect(run.calls.flatMap((c) => c.toolsAsked)).toEqual(["lookupCategories"]);
    expect(JSON.parse(run.answer)).toMatchObject({ category: "Ingredients" });
  });
  it("adds up the cost of every call", async () => {
    const run = await runWorker("x", recorded(), { model });
    expect(run.costUsd).toBeCloseTo(replies.reduce((sum, r) => sum + costUsd(model, r.usage.input_tokens, r.usage.output_tokens), 0), 12);
  });
  it("stops at the turn cap when the model never answers", async () => {
    const call = vi.fn(async () => asksAgain());
    const run = await runWorker("x", call, { model });
    expect(run.stoppedBecause).toBe("turn_cap");
    expect(call).toHaveBeenCalledTimes(5);
  });
  it("stops at the cost cap before paying for another call", async () => {
    const call = vi.fn(async () => asksAgain(30_000)); // six cents
    const run = await runWorker("x", call, { model });
    expect(run.stoppedBecause).toBe("cost_cap");
    expect(call).toHaveBeenCalledTimes(1);
  });
  it("tells the model when it asks for a tool that doesn't exist", async () => {
    const seen: unknown[] = [];
    const queue: ModelReply[] = [{ ...asksAgain(), content: [{ type: "tool_use", id: "t", name: "payInvoice", input: {} }] }, replies.at(-1)!];
    await runWorker("x", async (m) => { seen.push(structuredClone(m.at(-1))); return queue.shift()!; }, { model });
    expect(JSON.stringify(seen[1])).toContain("There is no tool called payInvoice");
  });
  it("reports an answer that was cut off, instead of trusting it", async () => {
    const run = await runWorker("x", async () => ({ stop_reason: "max_tokens", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: "{\"cat" }] }), { model });
    expect(run.stoppedBecause).toBe("truncated");
  });
});
