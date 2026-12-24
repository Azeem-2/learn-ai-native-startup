/// <reference types="@cloudflare/vitest-plugin/types" />
// One spec, two foundations. Every test runs on both, in Cloudflare's own runtime, with a scripted model.
import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { script } from "../script.ts";

interface Worker { ask(id: string, question: string): Promise<void>; answer(id: string): Promise<string | null>; crash(): Promise<void> }
const open = (name: string, id: string) => (exports as unknown as Record<string, { getByName(id: string): Worker }>)[name]!.getByName(id);
const question = "What did we spend on supplies in March 2026?", supplies = { call: { category: "supplies", month: "2026-03" } };
beforeEach(() => Object.assign(script, { steps: [], seen: [], toolRuns: 0 }));

/** The server dies after the tool has answered, while the model is thinking. */
async function killed(name: string, id: string) {
  script.steps = [supplies, null];
  await open(name, id).ask("q1", question);
  await vi.waitUntil(() => script.seen.length === 2, { timeout: 10_000 });
  script.steps = [{ say: "161.50 USD" }, { say: "161.50 USD" }];
  await expect(open(name, id).crash()).rejects.toThrow("died");
  return open(name, id);
}

describe.each(["PiWorker", "SdkWorker"])("%s", (name) => {
  it("answers from the tool", async () => {
    script.steps = [supplies, { say: "You spent 161.50 USD on supplies in March 2026." }];
    const w = open(name, `${name}-a`);
    await w.ask("q1", question);
    expect(await w.answer("q1")).toContain("161.50");
    expect(script.seen[1]).toContain("161.50"); // the figure came from the tool, which the model was shown
    expect(script.seen[1]).not.toContain("38.00"); // and February wasn't in it
  });
  it("tells the model to refuse a question outside its job", async () => {
    script.steps = [{ say: "I only answer questions about spending." }];
    const w = open(name, `${name}-b`);
    await w.ask("q1", "Write me a poem.");
    expect(await w.answer("q1")).toContain("only");
    expect([script.toolRuns, script.seen[0]!.includes("say that you only answer questions about spending")]).toEqual([0, true]);
  });
  it("gives the model the tool's refusal when its input makes no sense", async () => {
    script.steps = [{ call: { category: "everyone's salaries", month: "March" } }, { say: "I can't look that up." }];
    const w = open(name, `${name}-c`);
    await w.ask("q1", question);
    expect(await w.answer("q1")).toContain("can't");
    expect(script.seen[1]).not.toContain("161.50");
  });
});

describe("killed in the middle of a job", () => {
  it("Pi Durable finishes it by itself, and doesn't run the tool again", async () => {
    const w = await killed("PiWorker", "pi-k");
    expect(await w.answer("q1")).toBe("161.50 USD");
    expect(script.toolRuns).toBe(1);
  });
  it("the plain SDK forgets the question, and someone must ask again", async () => {
    const w = await killed("SdkWorker", "sdk-k");
    expect(await w.answer("q1")).toBeNull();
    script.steps = [supplies, { say: "161.50 USD" }];
    await w.ask("q1", question);
    expect(await w.answer("q1")).toBe("161.50 USD");
    expect(script.toolRuns).toBe(2); // everything is done and paid for again
  });
});
