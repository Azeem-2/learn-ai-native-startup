// The worker platform: who does the work, with which model, and how customers' own systems connect.
import { describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { openApi, ROUTES } from "../../src/api/v1.ts";
import { addWebhook, removeWebhook, sendWebhook, webhookJobs } from "../../src/api/webhooks.ts";
import { asAgent, systemTenant } from "../../src/core/tenant.ts";
import { seal, unseal } from "../../src/core/seal.ts";
import { assign, finish, judged, planContext, tokensOf } from "../../src/platform/assign.ts";
import { connectBankFeed, connectionOf, disconnect, saveConnection } from "../../src/platform/connections.ts";
import { requireProcess, requireTool, WORKERS } from "../../src/platform/registry.ts";
import { routingReport } from "../../src/platform/report.ts";
import { askModel } from "../../src/router/call.ts";
import { choose, MODELS, ROUTES as MODEL_ROUTES, type Registry, type Routes } from "../../src/router/models.ts";
import { TOOLS } from "../../src/tools/index.ts";
import { testCore } from "../support/core.ts";
import { scriptedModels } from "../support/models.ts";
import { admin, db, expense, makeShop } from "../support/seed.ts";

const desk = { db, stopped: async () => null };
const work = { id: "job-1", activity: "conversation", data: "customer-financial" } as const;

describe("the worker registry", () => {
  it("a tool outside a worker's contract is refused in code, whatever the model asks", async () => {
    const shop = await makeShop(), { use } = testCore();
    await expect(use(await shop.as("owner", "bookkeeper"), "show_dashboard", { period: "2026-03", parts: [] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(use(await shop.as("owner", "ai-app"), "request_approval", { request_id: crypto.randomUUID() })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(use(asAgent(await shop.as("owner"), "a-worker-nobody-registered"), "list_accounts")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await use(await shop.as("owner", "bookkeeper"), "list_accounts")).data.accounts).not.toHaveLength(0);
  });
  it("every tool named in a contract exists, and no worker's contract lets it approve", () => {
    const names = TOOLS.map((t) => t.name as string);
    for (const w of Object.values(WORKERS)) for (const tool of w.tools) expect(names).toContain(tool);
    expect(names.filter((n) => /approve/.test(n))).toEqual([]);
    expect(() => requireProcess("bookkeeper", "dream")).toThrow("isn't allowed");
    expect(() => requireProcess("learner", "dream")).not.toThrow();
    expect(() => requireTool("learner", "post_entries")).toThrow("isn't allowed");
  });
});

describe("assignments", () => {
  it("each piece of work has one worker, one company and one correlation ID, however often it starts", async () => {
    const a = await makeShop("A"), b = await makeShop("B");
    const one = await assign(desk, await a.as("owner"), work), again = await assign(desk, await a.as("owner"), work), other = await assign(desk, await b.as("owner"), work);
    expect(again).toEqual(one);
    expect(other.correlationId).not.toBe(one.correlationId);
    expect([one.companyId, other.companyId, one.worker]).toEqual([a.id, b.id, "bookkeeper"]);
    expect(await db.tx(b.id, (q) => q("SELECT correlation_id FROM assignments"))).toEqual([{ correlation_id: other.correlationId }]);
    await finish(db, a.id, one.id, null);
    await judged(db, a.id, one.correlationId, "accepted");
    await judged(db, a.id, one.correlationId, "rejected"); // a later no counts over an earlier yes
    expect(await admin("SELECT outcome, finished_at IS NOT NULL AS done FROM assignments WHERE company_id = $1", [a.id])).toEqual([{ outcome: "rejected", done: true }]);
  });
  it("a suspended worker takes no work, and work goes only to a worker allowed to see that data", async () => {
    const shop = await makeShop(), t = await shop.as("owner");
    await expect(assign({ db, stopped: async (w) => (w === "bookkeeper" ? "This worker is suspended." : null) }, t, work)).rejects.toMatchObject({ code: "STOPPED" });
    expect(await admin("SELECT 1 FROM assignments WHERE company_id = $1", [shop.id])).toEqual([]);
    expect((await assign({ db, stopped: async (w) => (w === "bookkeeper" ? "This worker is suspended." : null) }, t, { id: "d", activity: "draft_lesson", data: "customer-financial" })).worker).toBe("learner");
    await expect(assign(desk, t, { id: "p", activity: "draft_lesson", data: "personal" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("a reviewer's answer marks the work that asked, through its correlation ID", async () => {
    const shop = await makeShop(), { core } = testCore(), a = await assign(desk, await shop.as("owner"), work);
    const r = await core.door.command({ ...(await shop.as("owner", "bookkeeper")), correlationId: a.correlationId }, "post_entry", expense("900.00"), "job-00001");
    const { answerRequest } = await import("../../src/core/approvals.ts");
    await answerRequest(core, await shop.as("reviewer"), r.proposalId!, "reject", "wrong account");
    expect(await admin("SELECT outcome FROM assignments WHERE company_id = $1", [shop.id])).toEqual([{ outcome: "rejected" }]);
  });
  it("loads parts in order until the budget is full, and never cuts what must be there", () => {
    const part = (name: string, size: number, must = false) => ({ name, text: "x".repeat(size * 4), must });
    expect(planContext([part("rules", 50, true), part("lesson 1", 30), part("lesson 2", 40), part("lesson 3", 15)], 100)).toMatchObject({ tokens: 95, left_out: ["lesson 2"] });
    expect(() => planContext([part("rules", 101, true)], 100)).toThrow("over its budget");
    expect(tokensOf("12345")).toBe(2);
  });
});

describe("the model router", () => {
  const registry = { strict: { ...MODELS.main, id: "strict" }, cheap: { ...MODELS.small, id: "cheap", may: ["public", "synthetic"] }, spare: { ...MODELS.small, id: "spare" } } as unknown as Registry;
  const routes = (model: string, fallback: string | null) => ({ ...MODEL_ROUTES, conversation: { model, fallback } }) as Routes;
  it("never gives customer data to a model that may not see it, not even as a fallback", () => {
    expect(() => choose("conversation", "customer-financial", registry, routes("cheap", null))).toThrow("No model is allowed");
    expect(choose("conversation", "customer-financial", registry, routes("strict", "cheap"))).toMatchObject({ model: { id: "strict" }, fallback: null });
    expect(choose("conversation", "synthetic", registry, routes("cheap", "spare"))).toMatchObject({ model: { id: "cheap" }, fallback: { id: "spare" } });
  });
  it("falls back only inside the policy, writes why, and charges the usage to one worker, company and job", async () => {
    const shop = await makeShop(), a = await assign(desk, await shop.as("owner"), work);
    const ask = (fallback: string | null, replies: (string | Error)[], key: string) => askModel({ db, models: scriptedModels(replies, registry).models, registry, routes: routes("strict", fallback) }, a, { activity: "conversation", data: "customer-financial", system: "s", user: "u", maxTokens: 50, key });
    await expect(ask("cheap", [new Error("overloaded")], "one")).rejects.toThrow("overloaded"); // cheap may not see it, so there is nobody to ask
    expect(await ask("spare", [new Error("overloaded"), "hello"], "two")).toMatchObject({ text: "hello", model: "spare" });
    const rows = await admin("SELECT worker, model, job_id, correlation_id, fallback_from, fallback_reason FROM usage_rows WHERE company_id = $1 AND fallback_from IS NOT NULL", [shop.id]);
    expect(rows).toEqual([{ worker: `bookkeeper@${WORKERS.bookkeeper.version}`, model: "spare", job_id: "job-1", correlation_id: a.correlationId, fallback_from: "strict", fallback_reason: "overloaded" }]);
    const report = await routingReport(db, shop.id, "2026-01-01", "2100-01-01");
    expect(report.fallbacks).toEqual([{ model: "spare", instead_of: "strict", why: "overloaded", calls: 1 }]);
    expect((await routingReport(db, (await makeShop("Other")).id, "2026-01-01", "2100-01-01")).rows).toEqual([]);
  });
  it("the model that judges lessons is never the one that writes them", () => expect(MODEL_ROUTES.judge.model).not.toBe(MODEL_ROUTES.draft_lesson.model));
});

describe("connections", () => {
  it("a connection opens only for its own company, even when its row is copied", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), { core } = testCore(), { secret } = await connectBankFeed(core, await a.as("owner"));
    expect((await connectionOf(core, a.id, "bank-feed"))?.secret).toEqual({ secret });
    expect(await connectionOf(core, b.id, "bank-feed")).toBeNull();
    const [row] = await admin("SELECT sealed FROM connections WHERE company_id = $1", [a.id]);
    expect(row!.sealed).not.toContain(secret);
    await admin("INSERT INTO connections (company_id, kind, account_ref, sealed, connected_by) VALUES ($1,'bank-feed','x',$2,'x')", [b.id, row!.sealed]);
    await expect(connectionOf(core, b.id, "bank-feed")).rejects.toThrow();
    await expect(connectBankFeed(core, await a.as("reviewer"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(connectBankFeed(core, await a.as("owner", "bookkeeper"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await disconnect(core, await a.as("owner"), "bank-feed");
    expect(await connectionOf(core, a.id, "bank-feed")).toBeNull();
  });
  it("a sealed value opens only for the same use, with the same key", async () => {
    const s = await seal(["key"], "co_a", "one", "secret");
    expect(await unseal(["key"], "co_a", "one", s)).toBe("secret");
    for (const [key, company, use] of [["key", "co_a", "two"], ["key", "co_b", "one"], ["other", "co_a", "one"]] as const) await expect(unseal([key], company, use, s)).rejects.toThrow();
    const { core } = testCore(), shop = await makeShop();
    await saveConnection(core, await shop.as("owner"), "simulated-vendor", { accountRef: "acct-1", secret: { token: "t" } });
    expect(await connectionOf(core, shop.id, "bank-feed")).toBeNull();
  });
});

describe("webhooks", () => {
  const event = (companyId: string, topic = "close.report_ready") => ({ id: crypto.randomUUID(), companyId, topic, body: { period: "2026-03", key: "company/x/reports/2026-03.json" }, correlationId: "c", at: "2026-04-02T06:00:00.000Z" });
  it("signs each delivery in the Standard Webhooks format, so a receiver can check it and drop a copy", async () => {
    const shop = await makeShop(), { core } = testCore(), { id, secret } = await addWebhook(core, await shop.as("owner"), { url: "https://books.example.com/hook", events: ["close.closed"] });
    const e = event(shop.id), [job] = await webhookJobs(core, e), acted = new Set<string>();
    let answer = 500;
    const receiver = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const h = init!.headers as Record<string, string>, mac = createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${h["webhook-id"]}.${h["webhook-timestamp"]}.${init!.body}`).digest("base64");
      expect(h["webhook-signature"]).toBe(`v1,${mac}`);
      acted.add(h["webhook-id"]!); // the receiver keeps the ID, so a copy does nothing
      return new Response(null, { status: answer });
    });
    await expect(sendWebhook(core, job!, receiver)).rejects.toThrow("500"); // the queue sends it again
    answer = 200;
    expect(await sendWebhook(core, job!, receiver)).toBe("sent");
    expect(await sendWebhook(core, job!, receiver)).toBe("already sent");
    expect([receiver.mock.calls.length, acted.size, [...acted][0]]).toEqual([2, 1, e.id]);
    expect(JSON.parse(receiver.mock.calls[0]![1]!.body as string)).toEqual({ type: "close.closed", timestamp: e.at, data: { period: "2026-03" } }); // nothing about our storage
    const [kept] = await admin("SELECT sealed FROM webhook_endpoints WHERE company_id = $1 AND id = $2", [shop.id, id]);
    expect(kept!.sealed).toMatch(/^v2\./);
    expect(JSON.stringify(kept)).not.toContain(secret.slice(6));
  });
  it("goes only to the company it is about, and only for events it asked for", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), { core } = testCore();
    const { id } = await addWebhook(core, await a.as("owner"), { url: "https://a.example.com/hook", events: ["close.closed"] });
    expect(await webhookJobs(core, event(b.id))).toEqual([]);
    expect(await webhookJobs(core, event(a.id, "close.ready_to_approve"))).toEqual([]);
    const [job] = await webhookJobs(core, event(a.id)), send = vi.fn(async () => new Response(null, { status: 200 }));
    expect(await sendWebhook(core, { ...job!, companyId: b.id }, send).catch(() => "refused")).not.toBe("sent"); // another company can't use A's address
    await expect(removeWebhook(core, await b.as("owner"), id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await removeWebhook(core, await a.as("owner"), id);
    expect(await sendWebhook(core, job!, send)).toBe("gone");
    expect(send).not.toHaveBeenCalled();
  });
  it("takes only a public https address, from an owner, and stops when the receiver says it is gone", async () => {
    const shop = await makeShop(), { core } = testCore(), owner = await shop.as("owner");
    for (const url of ["http://a.example.com", "https://127.0.0.1/x", "https://[::1]/", "https://localhost/", "https://db.internal/", "https://a.example.com:8443/", "https://me:pw@a.example.com/", "https://ledger.test/hook", "nonsense"])
      await expect(addWebhook(core, owner, { url, events: ["close.closed"] })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(addWebhook(core, owner, { url: "https://a.example.com/", events: ["toString"] })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(addWebhook(core, await shop.as("reviewer"), { url: "https://a.example.com/", events: ["close.closed"] })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await addWebhook(core, owner, { url: "https://a.example.com/", events: ["close.closed"] });
    const [job] = await webhookJobs(core, event(shop.id));
    expect(await sendWebhook(core, job!, async () => new Response(null, { status: 410 }))).toBe("gone");
    expect(await webhookJobs(core, event(shop.id))).toEqual([]);
  });
});

describe("the API's description", () => {
  it("has every address, says approving is for people, and never asks for a company", () => {
    const api = openApi("https://ledger.test") as any;
    for (const r of ROUTES) expect(api.paths[r.path][r.method.toLowerCase()], r.path).toBeDefined();
    expect(api.paths["/requests/{request_id}/answer"].post.security).toEqual([]);
    const asked = JSON.stringify(Object.values(api.paths).flatMap((p: any) => Object.values(p).map((o: any) => [o.parameters, o.requestBody])));
    expect(asked).not.toMatch(/company_?id|tenant|user_id|"role"/i);
    expect(api.paths["/entries"].post.parameters.map((p: any) => p.name)).toContain("Idempotency-Key");
  });
});

describe("a system job", () => {
  it("is never a person", async () => {
    const shop = await makeShop(), { core } = testCore(), t = await systemTenant(db, shop.id, "schedule");
    await expect(addWebhook(core, t, { url: "https://a.example.com/", events: ["close.closed"] })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
