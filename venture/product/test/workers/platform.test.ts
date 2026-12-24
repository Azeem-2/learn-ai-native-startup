// The platform's own doors, in the real Workers runtime: the operator's routes, payments, settings, webhooks,
// the two background Workflows, and what an AI app gets from a company that hasn't paid.
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signPaymentEvent } from "../../src/billing/payments.ts";
import { PER_MINUTE } from "../../src/api/v1.ts";
import { createApiKey } from "../../src/api/keys.ts";
import { setUpCompany } from "../../src/platform/company.ts";
import { detector } from "../../src/env.ts";
import { conversationName } from "../../src/worker/conversation.ts";
import { dreamId, ingestId } from "../../src/workflows/ids.ts";
import { PEOPLE } from "../support/fakes.ts";
import { admin, expense, makeShop, type Shop } from "../support/seed.ts";
import { connect, raw, textOf, token } from "./connect.ts";
import { script } from "./main.ts";
import { calls, core, deliver, events, says, send, signIn, visit } from "./support.ts";

beforeEach(() => { script.steps = []; script.seen = []; });
afterEach(() => void vi.restoreAllMocks());
const KEY = { authorization: `Bearer ${env.OPS_KEY}`, "x-operator": "founder" };
const op = async (path: string, body?: object, headers: Record<string, string> = KEY) => { const r = await (body ? send(`/ops/${path}`, body, { headers }) : visit(`/ops/${path}`, { headers })); return { status: r.status, body: await r.json<any>() }; };
const talk = (shop: Shop) => {
  const stub = exports.Conversation.getByName(conversationName(shop.id, shop.people.owner, "whatsapp"));
  let n = 0;
  return { stub, say: async (text: string) => { const r = await stub.receive({ userId: shop.people.owner, companyId: shop.id, door: "whatsapp", messageId: `m${++n}`, text }); return "refused" in r ? r.refused : stub.reply(r.operationId); } };
};

describe("the operator's routes", () => {
  it("need the operator key and a name, whoever else is signed in", async () => {
    const shop = await makeShop(), cookie = await signIn(shop, "owner"), path = `companies/${shop.id}/routing`;
    for (const headers of [{}, { authorization: `Bearer ${"x".repeat(44)}`, "x-operator": "founder" }, { cookie }] as Record<string, string>[]) expect((await op(path, undefined, headers)).status).toBe(401);
    expect((await op(path, undefined, { authorization: KEY.authorization })).status).toBe(400);
    expect((await op(path)).body).toMatchObject({ rows: [] });
    expect((await op("companies/co_nobody/routing")).status).toBe(404);
  });
  it("the stop switch holds back one company's new work, a suspended worker takes none, and both are undone", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), one = talk(a), two = talk(b);
    await op("workers/bookkeeper", { action: "stop", company: a.id, reason: "a complaint" });
    expect(await one.say("hello")).toContain("a complaint");
    script.steps = [says("Hello B.")];
    expect(await two.say("hello")).toBe("Hello B.");
    await op("workers/bookkeeper", { action: "resume", company: a.id, reason: "it is settled" });
    await op("workers/bookkeeper", { action: "suspend", reason: "a bad release" });
    try { for (const t of [one, two]) expect(await t.say("hello again")).toContain("suspended"); } finally { await op("workers/bookkeeper", { action: "activate", reason: "it is fixed" }); }
    script.steps = [says("Back again.")];
    expect(await one.say("and now?")).toBe("Back again.");
    expect(await admin("SELECT action FROM audit_log WHERE company_id = $1 ORDER BY at", [a.id])).toEqual([{ action: "worker.stop" }, { action: "worker.resume" }]);
    expect((await op("workers/nobody", { action: "stop", reason: "a reason" })).status).toBe(400);
  });
  it("a new company can't start work until a person turns its pilot on", async () => {
    const shop = await makeShop(), id = `co_${crypto.randomUUID().slice(0, 12)}`;
    await admin(`INSERT INTO auth.organization (id, name, slug, "createdAt") VALUES ($1, 'New', $1, now())`, [id]);
    await admin(`INSERT INTO auth.member (id, "organizationId", "userId", role, "createdAt") VALUES (gen_random_uuid()::text, $1, $2, 'owner', now())`, [id, shop.people.owner]);
    await setUpCompany(core().db, id, "New", "USD", "PK");
    const fresh = { ...shop, id }, t = talk(fresh);
    expect(await t.say("hello")).toContain("/billing");
    expect((await op(`companies/${id}/plan`, { plan: "standard", reason: "for free" })).status).toBe(400); // only a payment does that
    expect((await op(`companies/${id}/plan`, { plan: "pilot", reason: "a signed pilot agreement" })).body).toEqual({ plan: "pilot" });
    script.steps = [says("Welcome.")];
    expect(await t.say("hello")).toBe("Welcome.");
  });
  it("erasing a company leaves nothing in the Durable Objects, the files or the database, and needs its ID twice", async () => {
    const shop = await makeShop(), t = talk(shop);
    script.steps = [calls("post_entries", { entry: expense("5.00") }), says("Done.")];
    await t.say("Post it");
    await env.FILES.put(`company/${shop.id}/receipts/1`, "x");
    expect(await t.stub.holds()).toBeGreaterThan(0);
    expect((await op(`companies/${shop.id}/erase`, { confirm: "yes", reason: "the customer asked" })).status).toBe(400);
    const { status, body } = await op(`companies/${shop.id}/erase`, { confirm: shop.id, reason: "the customer asked" });
    expect([status, body.verified, body.lines.filter((l: any) => l.left && !l.kept)]).toEqual([200, true, []]);
    expect((await env.FILES.list({ prefix: `company/${shop.id}/` })).objects).toEqual([]);
    expect(await admin("SELECT 1 FROM entries WHERE company_id = $1", [shop.id])).toEqual([]);
    expect((await op(`companies/${shop.id}/erasures`)).body.erasures).toMatchObject([{ scope: "company", requested_by: "operator:founder", verified: true }]);
  });
});

describe("one message is one assignment", () => {
  it("with one correlation ID through the door, the usage and the assignment", async () => {
    const shop = await makeShop(), t = talk(shop);
    script.steps = [calls("post_entries", { entry: expense("5.00") }), says("Done."), says("Yes.")];
    await t.say("Post it"); await t.say("Is it there?");
    const work = await admin("SELECT id, correlation_id, finished_at IS NOT NULL AS done FROM assignments WHERE company_id = $1 ORDER BY started_at", [shop.id]);
    expect(work.map((w) => w.done)).toEqual([true, true]);
    expect(new Set(work.map((w) => w.correlation_id)).size).toBe(2);
    expect(await admin("SELECT DISTINCT correlation_id FROM door_records WHERE company_id = $1", [shop.id])).toEqual([{ correlation_id: work[0]!.correlation_id }]);
    expect((await admin("SELECT job_id, correlation_id FROM usage_rows WHERE company_id = $1 ORDER BY at", [shop.id]))).toEqual(work.map((w) => ({ job_id: w.id, correlation_id: w.correlation_id })));
  });
  it("gets only the lessons its own company's owner approved", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), lesson = "Payments to City Power belong to account 6300.", { wordEmbed } = await import("../support/fakes.ts");
    const [v] = await wordEmbed([lesson]);
    await admin("INSERT INTO releases (company_id, version, manifest, made_by, state) VALUES ($1,1,'{}','x','current')", [a.id]);
    await admin("INSERT INTO memory (company_id, release_version, lesson_id, body, embedding, evidence) VALUES ($1,1,gen_random_uuid(),$2,$3,'{}')", [a.id, lesson, JSON.stringify(v)]);
    const systems: string[] = [];
    for (const shop of [a, b]) { script.steps = [(c) => { systems.push(JSON.stringify(c)); return says("ok"); }]; await talk(shop).say("Which account for payments to City Power?"); }
    expect(systems.map((s) => s.includes(lesson))).toEqual([true, false]);
  });
});

describe("payments", () => {
  const post = async (event: object, secret = env.STRIPE_WEBHOOK_SECRET) => { const raw = JSON.stringify(event); return visit("/webhooks/payments", { method: "POST", body: raw, headers: { "stripe-signature": await signPaymentEvent(raw, secret) } }); };
  it("only the processor's signature turns a plan on, and the same event counts once", async () => {
    const shop = await makeShop(), event = { id: `evt_${shop.id}`, type: "invoice.paid", data: { object: { created: Math.floor(Date.now() / 1000), customer: `cus_${shop.id}`, parent: { subscription_details: { metadata: { company_id: shop.id } } }, lines: { data: [{ period: { end: Math.floor(Date.now() / 1000) + 86_400 } }] } } } };
    const plan = async () => (await admin("SELECT plan FROM companies WHERE company_id = $1", [shop.id]))[0]!.plan;
    await admin("UPDATE companies SET plan = 'none' WHERE company_id = $1", [shop.id]);
    expect((await post(event, "a-guess")).status).toBe(401);
    expect(await plan()).toBe("none");
    expect([await (await post(event)).json(), await (await post(event)).json()]).toEqual([{ accepted: true }, { accepted: false }]);
    expect(await plan()).toBe("standard");
  });
  it("an AI app that can open a page takes the person to pay; one that can't gets the link; reading still works", async () => {
    const shop = await makeShop();
    await admin("UPDATE companies SET plan = 'none' WHERE company_id = $1", [shop.id]);
    const who = await token(shop, "reviewer"), opened: string[] = [], call = { name: "post_entries", arguments: { entry: expense("5.00") } };
    expect(textOf(await (await connect(who, { opened })).callTool(call))).toContain("http://localhost:8787/billing");
    expect(opened).toEqual(["http://localhost:8787/billing"]);
    const plain = await (await connect(who)).callTool(call);
    expect([plain.isError, textOf(plain)]).toEqual([true, expect.stringContaining("http://localhost:8787/billing")]);
    expect(textOf(await (await connect(who)).callTool({ name: "list_accounts", arguments: {} }))).toContain("6100");
    expect(await admin("SELECT 1 FROM entries WHERE company_id = $1", [shop.id])).toEqual([]);
  });
});

describe("settings and the API", () => {
  it("only a signed-in owner sees or changes settings, from our own page", async () => {
    const shop = await makeShop("Corner <b>Shop</b>"), cookie = await signIn(shop, "owner"), change = { country: "PK", ai_app_role: "reviewer", auto_close: true, learning_budget_usd: 2 };
    for (const path of ["/settings", "/billing"]) { const html = await (await visit(path, { cookie })).text(); expect(html).not.toContain("<b>Shop"); expect(html).toContain("<main"); }
    expect((await visit("/settings", { cookie: await signIn(shop, "reviewer") })).status).toBe(403);
    expect((await send("/api/settings/company", change, { cookie: await signIn(shop, "viewer") })).status).toBe(403);
    expect((await send("/api/settings/company", change, { cookie, headers: { origin: "http://evil.test" } })).status).toBe(403);
    expect((await send("/api/settings/company", change, { cookie })).status).toBe(200);
    expect((await send("/api/settings/constructor", {}, { cookie })).status).toBe(404);
    expect(await admin("SELECT ai_app_role, auto_close FROM companies WHERE company_id = $1", [shop.id])).toEqual([{ ai_app_role: "reviewer", auto_close: true }]);
    expect(await admin("SELECT detail->>'ai_app_role' AS role FROM audit_log WHERE company_id = $1 AND action = 'settings.changed'", [shop.id])).toEqual([{ role: "reviewer" }]);
  });
  it("the API describes itself, and one key can't use up everyone's turn", async () => {
    expect(await (await visit("/openapi.json")).json()).toMatchObject({ openapi: "3.1.0", paths: { "/entries": expect.anything() } });
    const shop = await makeShop(), make = async () => ({ authorization: `Bearer ${(await createApiKey(core(), await shop.as("owner"), { name: "till", role: "viewer", days: 1 })).key}` }), busy = await make(), quiet = await make();
    let last = 200;
    for (let i = 0; i <= 2 * PER_MINUTE && last === 200; i++) // twice, because a new minute may begin halfway
       last = (await visit("/api/v1/nothing", { headers: busy })).status === 429 ? 429 : 200;
    expect(last).toBe(429);
    const refused = await visit("/api/v1/accounts", { headers: busy });
    expect([refused.status, Number(refused.headers.get("retry-after"))]).toEqual([429, expect.any(Number)]);
    expect((await visit("/api/v1/accounts", { headers: quiet })).status).toBe(200);
  }, 60_000);
});

describe("events to a customer's own system", () => {
  it("a closed month reaches the webhook once, and a failing receiver is tried again alone", async () => {
    const shop = await makeShop(), cookie = await signIn(shop, "owner"), queued: any[] = [];
    vi.spyOn(env.JOBS, "sendBatch").mockImplementation(async (jobs: any) => { queued.push(...[...jobs].map((j) => j.body)); return undefined as never; });
    expect(await (await send("/api/settings/webhook-add", { url: "https://books.example.com/hook", events: ["close.closed"] }, { cookie })).json()).toMatchObject({ secret: expect.stringMatching(/^whsec_/) });
    await admin("INSERT INTO outbox (company_id, topic, body, correlation_id) VALUES ($1,'close.report_ready','{\"period\":\"2026-03\"}','c')", [shop.id]);
    vi.spyOn(env.EMAIL, "send").mockResolvedValue({ messageId: "x" } as never);
    const jobs = (await events(shop.id)).map((event) => ({ kind: "event" as const, event }));
    await deliver(...jobs, ...jobs);
    const hook = queued.filter((j) => j.kind === "webhook");
    expect(hook).toHaveLength(1);
    let status = 503;
    const out = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status }));
    expect(await deliver(hook[0])).toEqual(["retry"]);
    status = 200;
    expect(await deliver(hook[0], hook[0])).toEqual(["ack", "ack"]);
    expect(out).toHaveBeenCalledTimes(2);
  });
});

describe("the background Workflows", () => {
  const done = async (w: Workflow<any>, id: string) => { const run = await w.get(id); await vi.waitUntil(async () => ["complete", "errored"].includes((await run.status()).status), { timeout: 30_000, interval: 200 }); return run.status(); };
  it("a document the owner adds is read once and can then be searched", async () => {
    const shop = await makeShop(), cookie = await signIn(shop, "owner");
    const { id } = await (await send("/api/settings/document-add", { title: "Lease", text: `The rent is due on the first day of each month. Ask ${PEOPLE[0]}.` }, { cookie })).json<{ id: string }>();
    expect(await done(env.INGEST, ingestId({ companyId: shop.id, documentId: id }))).toMatchObject({ status: "complete", output: { passages: 1 } });
    const { data } = await (await import("../../src/tools/index.ts")).runTool("search_documents", { question: "rent due first day each month" }, { core: core(), t: await shop.as("viewer"), key: "search-001" });
    expect(data).toMatchObject({ found: true, passages: [{ quote: expect.stringContaining("[PRIVATE_PERSON]") }] });
  });
  it("a dream leaves candidates for the owner, and the two models it uses are different", async () => {
    const shop = await makeShop(), c = core(), { keepExperience } = await import("../../src/learning/learning.ts"), used: string[] = [];
    for (let i = 0; i < 24; i++) await keepExperience(c, shop.id, { assignmentId: `close:${i}`, worker: "closer", activity: "categorize", subject: `City Power ${i}`, input: `City Power ${i}, paid out ${40 + i}.00 USD`, output: "asked the owner", verdict: "corrected", correction: "6300", by: "owner", source: "person", correlationId: "c" });
    const read = (x: any) => JSON.parse(x.messages.at(-1).content.map?.((p: any) => p.text).join("") ?? x.messages.at(-1).content);
    const answer = (code: string | null) => (x: any, _o: any, _s: any, model: any) => { used.push(model.id); return says(JSON.stringify({ answers: Object.fromEntries(read(x).lines.map((l: any) => [l.n, code])) })); };
    script.steps = [(x: any, _o: any, _s: any, model: any) => { used.push(model.id); return says(JSON.stringify({ lessons: [{ lesson: "Payments to City Power belong to account 6300.", evidence: read(x).records.slice(0, 4).map((r: any) => r.id) }] })); }, answer(null), answer("6300"), says('{"ok":true,"why":"Supported."}')];
    const params = { companyId: shop.id, week: "2026-W10" };
    await env.DREAM.create({ id: dreamId(params), params });
    expect(await done(env.DREAM, dreamId(params))).toMatchObject({ status: "complete", output: { stopped: null, proposed: 1, passed: 1 } });
    expect(used[0]).not.toBe(used[1]);
    expect(await admin("SELECT 1 FROM memory WHERE company_id = $1", [shop.id])).toEqual([]);
    const html = await (await visit("/settings", { cookie: await signIn(shop, "owner") })).text();
    expect(html).toContain("City Power belong to account 6300");
  }, 60_000);
  it("a run whose ID doesn't match its company refuses to start", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), id = dreamId({ companyId: a.id, week: "2026-W11" });
    await env.DREAM.create({ id, params: { companyId: b.id, week: "2026-W11" } });
    expect((await done(env.DREAM, id)).status).toBe("errored");
  });
});

describe("skills over MCP, and the privacy filter", () => {
  it("an AI app finds a company's skill after its owner approves it, and nobody else's ever", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), cookie = await signIn(a, "owner"), uri = "skill://company-books/SKILL.md";
    const app = await connect(await token(a, "viewer")), list = async (x = app) => (await x.listResources()).resources.map((r) => r.uri);
    const { version } = await (await send("/api/settings/skill-draft", {}, { cookie })).json<{ version: number }>();
    expect(await list()).not.toContain(uri);
    await expect(app.readResource({ uri })).rejects.toThrow();
    expect((await send("/api/settings/skill-approve", { version }, { cookie })).status).toBe(200);
    expect(await list()).toContain(uri);
    expect(JSON.stringify((await raw(await token(a, "viewer"), "skills/list", {})).body.result.skills)).toContain("company-books");
    const text = ((await app.readResource({ uri })).contents[0] as { text: string }).text;
    expect(text).toMatch(/^---\nname: company-books\n/);
    expect(text).toContain("6100");
    const other = await connect(await token(b, "owner"));
    expect(await list(other)).not.toContain(uri);
    await expect(other.readResource({ uri })).rejects.toThrow();
  });
  it("with no filter running, text that needs masking is refused instead of sent", async () => {
    await expect(detector({ ...env, PRIVACY_FILTER: "off" } as Env, exports as never)("Some text")).rejects.toThrow();
  });
});
