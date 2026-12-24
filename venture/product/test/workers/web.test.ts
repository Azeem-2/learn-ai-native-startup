import { jpeg, png as makePng } from "../support/files.ts";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApprovalLink } from "../../src/core/approvals.ts";
import { createApiKey, revokeApiKey } from "../../src/api/keys.ts";
import { createLinkCode } from "../../src/channels/whatsapp.ts";
import { uploadLink, waitingReceipts } from "../../src/tools/receipts.ts";
import { hmac } from "../../src/core/hash.ts";
import { connectBankFeed } from "../../src/platform/connections.ts";
import { publishOutbox, signBankEvent, startDueCloses } from "../../src/workflows/events.ts";
import { admin, expense, makeShop } from "../support/seed.ts";
import { script } from "./main.ts";
import { bankLine, calls, core, deliver, events, says, send, signIn, visit } from "./support.ts";

beforeEach(() => { script.steps = []; script.seen = []; });
afterEach(() => void vi.restoreAllMocks());
const entries = (company: string) => admin("SELECT 1 FROM entries WHERE company_id = $1", [company]);

describe("the site", () => {
  it("shows OpenAI the token that proves the domain is ours, and nothing until we have one", async () => {
    const at = "/.well-known/openai-apps-challenge", r = await visit(at);
    expect([r.status, r.headers.get("content-type"), await r.text()]).toEqual([200, "text/plain; charset=utf-8", "made-up-domain-token"]);
    const { route } = await import("../../src/api/http.ts"), without = await route(new Request(`http://localhost:8787${at}`), { ...env, OPENAI_DOMAIN_TOKEN: "off" } as Env, core(), {} as never);
    expect(without.status).toBe(404);
  });
  it("sends a stranger to sign in, and serves nothing private", async () => {
    const r = await visit("/app");
    expect([r.status, r.headers.get("location")]).toEqual([302, "http://localhost:8787/sign-in?next=%2Fapp"]);
    expect((await visit("/api/v1/accounts", { headers: { origin: "http://localhost:8787" } })).status).toBe(401);
    expect((await visit("/healthz")).status).toBe(200);
  });
  it("has a status page anyone can read, with the note we post on it", async () => {
    expect(await (await visit("/status")).text()).toContain("No notice is posted.");
    const { route } = await import("../../src/api/http.ts"), posted = await route(new Request("http://localhost:8787/status"), { ...env, STATUS_NOTE: "The assistant is slow today." } as never, core(), {} as never);
    expect(await posted.text()).toContain("The assistant is slow today.");
  });
  it("serves the questions and approvals files its settings page links to, and lets a person unlink a lost phone", async () => {
    const shop = await makeShop(), cookie = await signIn(shop, "owner"), year = new Date().getUTCFullYear();
    for (const file of ["questions", "approvals"]) expect((await visit(`/export/${file}.csv?year=${year}`, { cookie })).status).toBe(200);
    await admin("INSERT INTO phone_links (company_id, user_id, phone_hash, phone, last_message_at) VALUES ($1,$2,'h','+920000000009', now())", [shop.id, shop.people.owner]);
    expect((await send("/api/phone-unlink", {}, { cookie })).status).toBe(200);
    expect(await admin("SELECT 1 FROM phone_links WHERE company_id = $1", [shop.id])).toEqual([]);
  });
  it("approval: a person's own request says someone else must approve it, even when an AI app adds its name to the link", async () => {
    const shop = await makeShop(), c = core(), r = await c.door.command(await shop.as("owner", "ai-app"), "post_entry", expense("900.00"), "job-00009"), cookie = await signIn(shop, "owner");
    const path = new URL(await createApprovalLink(c, await shop.as("owner"), r.proposalId!, shop.people.owner)).pathname, page = await visit(`${path}?utm_source=chatgpt.com`, { cookie }), html = await page.text();
    expect([page.status, JSON.parse(/id="data"[^>]*>([^<]*)</.exec(html)![1]!).view.requests[0].yours]).toEqual([200, true]);
    expect((await send(path, { decision: "approve" }, { cookie })).status).toBe(403);
  });
  it("approval: the named reviewer opens the link, approves once, and nobody else can", async () => {
    const shop = await makeShop(), c = core(), big = await c.door.command(await shop.as("owner", "bookkeeper"), "post_entry", expense("900.00", { memo: "<script>alert(1)</script>" }), "job-00001");
    const path = new URL(await createApprovalLink(c, await shop.as("owner", "bookkeeper"), big.proposalId!, shop.people.reviewer)).pathname;
    expect((await visit(path)).status).toBe(302);
    const cookie = await signIn(shop, "reviewer"), html = await (await visit(path, { cookie })).text();
    expect(html).toContain("900.00 USD");
    expect(html).not.toContain("<script>alert"); // text from a customer is never markup
    expect((await visit(path, { cookie: await signIn(shop, "viewer") })).status).toBe(403);
    expect((await send(path, { decision: "approve" }, { cookie, headers: { origin: "http://evil.test" } })).status).toBe(403);
    expect(await entries(shop.id)).toHaveLength(0);
    for (let i = 0; i < 2; i++) expect(await (await send(path, { decision: "approve", seconds: 90 + i * 10_000 }, { cookie })).json()).toMatchObject({ status: "committed" });
    expect(await entries(shop.id)).toHaveLength(1);
    expect(await admin("SELECT kind, review_minutes::text AS minutes FROM usage_rows WHERE company_id = $1", [shop.id])).toEqual([{ kind: "review", minutes: "1.50" }]); // counted once
    expect((await visit(`${path}x`, { cookie })).status).toBe(404);
  });
  it("the home page shows what waits, and a viewer gets no buttons", async () => {
    const shop = await makeShop("Corner <b>Shop</b>");
    await core().door.command(await shop.as("owner"), "post_entry", expense("900.00"), "job-00001");
    const look = async (r: "reviewer" | "viewer") => (await visit("/app", { cookie: await signIn(shop, r) })).text();
    const reviewer = await look("reviewer"), viewer = await look("viewer");
    expect(reviewer).toContain("data-answer=\"approve\"");
    expect(reviewer).not.toContain("<b>Shop");
    expect(viewer).toContain("900.00 USD");
    expect(viewer).not.toContain("data-answer=\"approve\"");
  });
});

describe("receipts from the browser", () => {
  const png = makePng() as Uint8Array<ArrayBuffer>;
  it("the link works for one person in one company, for a while, and only for a real picture or PDF", async () => {
    const shop = await makeShop(), other = await makeShop("Other"), c = core(), path = async (s: typeof shop, r: "reviewer" | "owner") => new URL((await uploadLink(c, await s.as(r))).url).pathname;
    const mine = await path(shop, "reviewer"), cookie = await signIn(shop, "reviewer"), post = (p: string, body: Uint8Array<ArrayBuffer>, who = cookie) => visit(p, { method: "POST", body, cookie: who });
    expect((await visit(mine)).status).toBe(302);
    expect((await visit(mine, { cookie })).status).toBe(200);
    expect((await post(mine, png, await signIn(shop, "owner"))).status).toBe(404);
    expect((await post(await path(other, "reviewer"), png)).status).toBe(404);
    expect((await post(mine.replace(/\.(\d+)\./, (_m, at) => `.${Number(at) + 1}.`), png)).status).toBe(404);
    expect((await post(mine, new TextEncoder().encode("<script>not a picture</script>"))).status).toBe(400);
    const { receipt_id } = await (await post(mine, png)).json<any>();
    expect(await waitingReceipts(c, await shop.as("reviewer"))).toMatchObject([{ receipt_id, type: "image/png" }]);
    expect(await waitingReceipts(c, await other.as("reviewer"))).toEqual([]);
    expect(await env.FILES.head(`company/${shop.id}/receipts/${receipt_id}`)).not.toBeNull();
    await expect(uploadLink(c, await shop.as("viewer"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    vi.useFakeTimers({ now: Date.now() + 16 * 60_000, toFake: ["Date"] });
    try { expect((await post(mine, png)).status).toBe(410); } finally { vi.useRealTimers(); }
  });
});

describe("the API", () => {
  const key = (over = {}) => ({ name: "till", role: "reviewer" as const, days: 30, ...over });
  it("an API key reaches its own company, repeats safely, and can never approve", async () => {
    const shop = await makeShop(), other = await makeShop("Other"), c = core(), { id, key: token } = await createApiKey(c, await shop.as("owner"), key());
    const headers = { authorization: `Bearer ${token}`, "idempotency-key": "till-0001" };
    for (let i = 0; i < 2; i++) expect(await (await send("/api/v1/entries", { entry: expense("5.00") }, { headers })).json()).toMatchObject({ status: "done" });
    expect(await entries(shop.id)).toHaveLength(1);
    expect((await send("/api/v1/entries", { entry: expense("5.00") }, { headers: { authorization: headers.authorization } })).status).toBe(400);
    const { request_id } = await (await send("/api/v1/entries", { entry: expense("900.00") }, { headers: { ...headers, "idempotency-key": "till-0002" } })).json<any>();
    expect((await send(`/api/v1/requests/${request_id}/answer`, { decision: "approve" }, { headers })).status).toBe(403);
    expect(await (await visit(`/api/v1/transactions?period=2026-03&company_id=${other.id}`, { headers })).text()).not.toContain(other.id);
    expect(JSON.stringify(await admin("SELECT * FROM api_keys WHERE company_id = $1", [shop.id]))).not.toContain(token.slice(8));
    await revokeApiKey(c, await shop.as("owner"), id);
    expect((await visit("/api/v1/accounts", { headers })).status).toBe(401);
  });
  it("a key made by someone who is no longer an owner stops working, and only an owner can make one", async () => {
    const shop = await makeShop(), c = core(), { key: token } = await createApiKey(c, await shop.as("owner"), key());
    await expect(createApiKey(c, await shop.as("reviewer"), key())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createApiKey(c, await shop.as("owner", "bookkeeper"), key())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await admin(`UPDATE auth.member SET role = 'viewer' WHERE "userId" = $1`, [shop.people.owner]);
    expect((await visit("/api/v1/accounts", { headers: { authorization: `Bearer ${token}` } })).status).toBe(401);
  });
  it("a signed-in browser from another site is refused", async () => {
    const shop = await makeShop(), cookie = await signIn(shop, "owner");
    expect((await send("/api/v1/entries", { entry: expense("5.00") }, { cookie, headers: { origin: "http://evil.test", "idempotency-key": "evil-0001" } })).status).toBe(403);
    expect((await send("/api/v1/entries", { entry: expense("5.00") }, { cookie, headers: { "idempotency-key": "good-0001" } })).status).toBe(200);
  });
});

describe("events in and out", () => {
  const feed = async (company: string, secret: string, body: object, at = Math.floor(Date.now() / 1000)) => {
    const raw = JSON.stringify(body);
    return visit(`/webhooks/bank/${company}`, { method: "POST", body: raw, headers: { "x-timestamp": String(at), "x-signature": await signBankEvent(secret, at, raw) } });
  };
  it("a bank event counts once, and a forged, late or borrowed signature is refused", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), { secret } = await connectBankFeed(core(), await a.as("owner")), event = { id: "evt-1", company_id: b.id, lines: [bankLine("l1", "Paper Barn", "-42.50")] };
    expect(await (await feed(a.id, secret, event)).json()).toEqual({ accepted: true, added: 1 });
    expect(await (await feed(a.id, secret, event)).json()).toEqual({ accepted: false, added: 0 });
    expect((await feed(a.id, "wrong", { ...event, id: "evt-2" })).status).toBe(401);
    expect((await feed(b.id, secret, { ...event, id: "evt-3" })).status).toBe(401); // A's secret can't speak for B
    expect((await feed(a.id, secret, { ...event, id: "evt-4" }, Math.floor(Date.now() / 1000) - 3600)).status).toBe(401);
    expect(await admin("SELECT company_id FROM bank_lines WHERE company_id = ANY($1)", [[a.id, b.id]])).toEqual([{ company_id: a.id }]);
  });
  it("an approval request emails its reviewer once, however often the event arrives", async () => {
    const shop = await makeShop(), c = core(), mail = vi.spyOn(env.EMAIL, "send").mockResolvedValue({ messageId: "x" } as never);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network in this test"));
    const t = await shop.as("owner", "bookkeeper"), r = await c.door.command(t, "post_entry", expense("900.00"), "job-00001");
    const { sendForApproval } = await import("../../src/tools/index.ts");
    await sendForApproval(c, t, r.proposalId!);
    const jobs = (await events(shop.id)).map((event) => ({ kind: "event" as const, event }));
    expect(await deliver(...jobs, ...jobs)).toEqual(jobs.concat(jobs).map(() => "ack"));
    expect(mail).toHaveBeenCalledTimes(1);
    expect(mail.mock.calls[0]![0]).toMatchObject({ to: `${shop.people.reviewer}@example.test` });
  });
  it("the outbox sends what is waiting, and keeps it when sending fails", async () => {
    const shop = await makeShop(), c = core();
    await c.door.command(await shop.as("owner"), "post_entry", expense("5.00"), "job-00001");
    await admin("INSERT INTO outbox (company_id, topic, body, correlation_id) VALUES ($1,'test','{}','test')", [shop.id]);
    await expect(publishOutbox(c.db, shop.id, async () => { throw new Error("queue down"); })).rejects.toThrow("queue down");
    const sent: string[] = [];
    expect(await publishOutbox(c.db, shop.id, async (e) => void sent.push(...e.map((x) => x.id)))).toBeGreaterThan(0);
    expect(await publishOutbox(c.db, shop.id, async (e) => void sent.push(...e.map((x) => x.id)))).toBe(0);
    expect(new Set(sent).size).toBe(sent.length);
  });
  it("the schedule closes last month, only for companies that asked", async () => {
    const shop = await makeShop(), c = core(), started: string[] = [], fake = { ...c, startClose: async (_: unknown, period: string) => (started.push(period), { id: period, started: true }) } as never;
    expect(await startDueCloses(fake, shop.id, new Date("2026-01-02"))).toBeNull();
    await admin("UPDATE companies SET auto_close = true WHERE company_id = $1", [shop.id]);
    expect(await startDueCloses(fake, shop.id, new Date("2026-01-02"))).toBe("2025-12");
  });
});

describe("WhatsApp", () => {
  const phone = () => `1555${Math.floor(Math.random() * 1e7).toString().padStart(7, "0")}`;
  function meta(media?: { type: string; body: Uint8Array; url?: string }) { // Meta's API, played by the test
    const said: { to: string; text: string }[] = [], asked: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input); asked.push(url);
      if (url.endsWith("/messages")) { const b = JSON.parse(String(init!.body)); said.push({ to: b.to, text: b.text?.body ?? `template:${b.template.name}` }); return Response.json({}); }
      if (url.includes("graph.facebook.com")) return Response.json({ url: media!.url ?? "https://lookaside.fbsbx.com/file", file_size: media!.body.length });
      return new Response(media!.body as BodyInit);
    });
    return { said, asked };
  }
  const message = (from: string, text: string, over = {}) => ({ kind: "whatsapp" as const, message: { id: `wamid.${crypto.randomUUID()}`, from, text, media: null, kind: "text", ...over } });
  const link = async () => {
    const shop = await makeShop(), from = phone(), code = await createLinkCode(core(), await shop.as("owner"));
    const { said } = meta(); await deliver(message(from, `LINK ${code}`));
    expect(said.at(-1)!.text).toContain("now linked"); vi.restoreAllMocks();
    return { shop, from, code };
  };
  it("the webhook takes only Meta's own signature on the exact bytes", async () => {
    const queued = vi.spyOn(env.JOBS, "sendBatch").mockResolvedValue(undefined as never);
    const raw = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: "100200300" }, messages: [{ id: "wamid.1", from: "15550001", type: "text", text: { body: "hi" } }] } }] }] });
    const post = async (body: string, signature: string) => (await exports.default.fetch("http://localhost:8787/channels/whatsapp", { method: "POST", body, headers: { "x-hub-signature-256": signature } })).status;
    const good = `sha256=${await hmac("test-app-secret", raw)}`;
    expect(await post(raw, good)).toBe(200);
    expect(await post(raw.replace("hi", "ho"), good)).toBe(401);
    expect(await post(raw, "sha256=00")).toBe(401);
    expect(queued).toHaveBeenCalledTimes(1);
    expect(await (await visit("/channels/whatsapp?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=42")).text()).toBe("42");
    expect((await visit("/channels/whatsapp?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42")).status).toBe(403);
  });
  it("a photo of a receipt becomes one entry, with the photo kept, and a second delivery changes nothing", async () => {
    const { shop, from } = await link(), { said } = meta({ type: "image/jpeg", body: jpeg(`photo ${from}`) });
    script.steps = [(c) => calls("record_expense", { receipt_id: /receipt_id is ([0-9a-f]{64})/.exec(JSON.stringify(c.messages))![1]!, supplier: "Paper Barn", date: "2026-03-10", total: "42.50", currency: "USD" }), says("Recorded 42.50 USD.")];
    const m = message(from, "paper", { media: { id: "media1", mimeType: "image/jpeg" }, kind: "image" });
    expect(await deliver(m, m)).toEqual(["ack", "ack"]);
    expect(said).toEqual([{ to: from, text: "Recorded 42.50 USD." }]);
    expect(await entries(shop.id)).toHaveLength(1);
    expect((await env.FILES.list({ prefix: `company/${shop.id}/receipts/` })).objects).toHaveLength(1);
  });
  it("never sends our token anywhere but Meta", async () => {
    const { from } = await link(), { asked } = meta({ type: "image/jpeg", body: new Uint8Array([1]), url: "https://evil.test/file" });
    await deliver(message(from, "", { media: { id: "media1", mimeType: "image/jpeg" }, kind: "image" }));
    expect(asked.join()).not.toContain("evil.test");
  });
  it("an unknown number gets one invitation a day and nothing else", async () => {
    const from = phone(), { said } = meta();
    await deliver(message(from, "What were our sales?"), message(from, "Hello?"));
    expect(said).toHaveLength(1);
    expect(said[0]!.text).toContain("sign in");
    expect(script.seen).toEqual([]);
  });
  it("a code works once, expires, and one number belongs to one member", async () => {
    const { shop, from, code } = await link(), { said } = meta(), second = phone();
    await deliver(message(second, `LINK ${code}`)); // unknown code, from an unlinked number
    expect(said.at(-1)!.text).toContain("isn't right");
    const late = await createLinkCode(core(), await shop.as("viewer"));
    await admin("UPDATE phone_codes SET expires_at = now() - interval '1 minute' WHERE company_id = $1 AND used_at IS NULL", [shop.id]);
    await deliver(message(second, `LINK ${late}`));
    expect(said.at(-1)!.text).toContain("expired");
    expect(await admin("SELECT user_id FROM phone_links WHERE company_id = $1", [shop.id])).toEqual([{ user_id: shop.people.owner }]);
    await deliver(message(from, "STOP"));
    expect(await admin("SELECT 1 FROM phone_links WHERE company_id = $1", [shop.id])).toEqual([]);
  });
  it("outside 24 hours it sends only the approved template, with no details", async () => {
    const { shop, from } = await link(), { said } = meta(), { remind } = await import("../../src/channels/whatsapp.ts");
    const settings = { appSecret: "a", accessToken: "b", phoneNumberId: "1", verifyToken: "c" };
    await admin("UPDATE phone_links SET last_message_at = now() - interval '25 hours' WHERE company_id = $1", [shop.id]);
    expect(await remind(core(), settings, shop.id, shop.people.owner, "900.00 USD to Corner Property waits")).toBe(true);
    expect(said).toEqual([{ to: from, text: "template:ledger_desk_waiting" }]);
    expect(await remind(core(), settings, shop.id, shop.people.viewer, "x")).toBe(false);
  });
});
