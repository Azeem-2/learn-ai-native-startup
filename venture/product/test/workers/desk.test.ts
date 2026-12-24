// The free plan stops a plain request after 10 ms of computing, so requests do their work in an object (src/desk.ts).
import { createExecutionContext } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../src/index.ts";
import { Desk } from "../../src/desk.ts";
import { makeShop } from "../support/seed.ts";
import { BASE, signIn, visit } from "./support.ts";

afterEach(() => void vi.restoreAllMocks());
const ask = (path: string, over: Partial<Env> = {}, ex: unknown = exports) => worker.fetch!(new Request(BASE + path) as never, { ...env, ...over } as Env, Object.assign(createExecutionContext(), { exports: ex }) as never);

describe("where the work is done", () => {
  it("in the object, unless we say the Worker, and the health check never needs it", async () => {
    const used = vi.spyOn(Desk.prototype, "fetch");
    expect((await ask("/sign-in", { WORK_IN: "object" })).status).toBe(200);
    expect(used).toHaveBeenCalledTimes(1);
    expect((await ask("/sign-in", { WORK_IN: "worker" })).status).toBe(200);
    expect((await ask("/healthz", { WORK_IN: "object" })).status).toBe(200);
    expect(used).toHaveBeenCalledTimes(1);
  });
  it("two companies asking at the same moment each get their own books", async () => {
    const a = await makeShop("Alpha Desk"), b = await makeShop("Beta Desk"), ca = await signIn(a, "owner"), cb = await signIn(b, "owner");
    const pages = await Promise.all(Array.from({ length: 12 }, (_, i) => visit("/app", { cookie: i % 2 ? cb : ca }).then((r) => r.text())));
    pages.forEach((text, i) => { expect(text).toContain(i % 2 ? "Beta Desk" : "Alpha Desk"); expect(text).not.toContain(i % 2 ? "Alpha Desk" : "Beta Desk"); });
  });
  it("when the object stops halfway, nothing is tried again and nobody is told it worked", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined), fetch = vi.fn(async () => { throw new Error("the object was reset"); });
    const r = await ask("/app", { WORK_IN: "object" }, { Desk: { getByName: () => ({ fetch }) } });
    expect(r.status).toBe(503);
    expect(await r.text()).toContain("can't say it was done");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.join()).toContain("desk.failed");
  });
});
