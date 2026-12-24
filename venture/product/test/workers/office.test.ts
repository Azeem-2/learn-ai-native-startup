// Our own workers (support and office), the sandbox, and what the review found, in the real Worker.
import { env, exports } from "cloudflare:workers";
import { createExecutionContext } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { DAILY, WEEKLY } from "../../src/index.ts";
import { admin, expense, makeShop } from "../support/seed.ts";
import { script } from "./main.ts";
import { core, deliver, events, says, send, signIn, visit } from "./support.ts";

beforeEach(() => { script.steps = []; script.seen = []; });
afterEach(() => void vi.restoreAllMocks());
const run = (cron: string) => worker.scheduled!({ cron, scheduledTime: Date.now(), noRetry: () => undefined } as never, env, Object.assign(createExecutionContext(), { exports }) as never);

describe("support and the founder's brief", () => {
  it("a message is sorted by the small model, reaches us once when it is urgent, and is in the week's brief", async () => {
    const shop = await makeShop(), cookie = await signIn(shop, "viewer"), mail = vi.spyOn(env.EMAIL, "send").mockResolvedValue({ messageId: "x" } as never);
    expect((await send("/api/feedback", { kind: "bug", text: "Nothing happens when I press the button" }, { cookie })).status).toBe(200);
    script.steps = [says('{"severity":2,"why":"They can\'t work."}') as never];
    const jobs = (await events(shop.id)).map((event) => ({ kind: "event" as const, event }));
    expect(await deliver(...jobs, ...jobs)).toEqual(["ack", "ack"]);
    expect(script.seen).toHaveLength(1);
    expect(mail.mock.calls.map(([m]: any) => [m.to, m.text.includes("press the button")])).toEqual([["founder@ledger.test", false]]);
    await run(WEEKLY);
    const brief = mail.mock.calls.map(([m]: any) => m).find((m: any) => m.subject === "Your week at Ledger Desk");
    expect(brief.text).toContain(`${shop.id}: 1 messages open`);
  });
  it("a refund that was refused reaches us by email, with no customer's details", async () => {
    const shop = await makeShop(), mail = vi.spyOn(env.EMAIL, "send").mockResolvedValue({ messageId: "x" } as never);
    await admin("INSERT INTO outbox (company_id, topic, body, correlation_id) VALUES ($1,'billing.person_needed',$2,'c')", [shop.id, JSON.stringify({ what: "refund_failed", invoice: "in_1" })]);
    expect(await deliver(...(await events(shop.id)).map((event) => ({ kind: "event" as const, event })))).toEqual(["ack"]);
    expect(mail.mock.calls.map(([m]: any) => [m.to, /refused to refund/.test(m.text), m.text.includes(shop.id)])).toEqual([["founder@ledger.test", true, true]]);
  });
  it("work that failed eight times is said out loud, without what it carried", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined), mail = vi.spyOn(env.EMAIL, "send").mockResolvedValue({ messageId: "x" } as never), ackAll = vi.fn();
    await worker.queue!({ queue: "ledger-desk-staging-dead", ackAll, messages: [{ id: "m1", body: { kind: "event", event: { id: "e1", companyId: "co", topic: "approval.requested", body: { secret: "words" }, correlationId: "c", at: "" } } }] } as never, env, createExecutionContext() as never);
    expect(said.mock.calls.flat().join()).toMatch(/job.gave_up.*approval.requested/);
    expect(said.mock.calls.flat().join()).not.toContain("words");
    expect([mail.mock.calls.length, ackAll.mock.calls.length]).toEqual([1, 1]);
  });
});

it("every night the sandbox is emptied and filled, and nobody else is touched", async () => {
  const real = await makeShop("Real"), demo = await makeShop("Demo"), c = core();
  vi.spyOn(env.EMAIL, "send").mockResolvedValue({ messageId: "x" } as never);
  await admin("UPDATE companies SET plan = 'sandbox' WHERE company_id = $1", [demo.id]);
  for (const s of [real, demo]) await c.door.command(await s.as("owner"), "post_entry", expense("5.00"), "entry-0001");
  await run(DAILY);
  const count = async (id: string) => (await admin("SELECT (SELECT count(*) FROM entries WHERE company_id = $1)::int AS entries, (SELECT count(*) FROM bank_lines WHERE company_id = $1)::int AS lines", [id]))[0];
  expect([await count(real.id), await count(demo.id)]).toEqual([{ entries: 1, lines: 0 }, { entries: 0, lines: 12 }]);
}, 120_000);

it("A4: nobody can register an AI app of their own", async () => {
  const shop = await makeShop(), cookie = await signIn(shop, "owner");
  for (const path of ["oauth2/create-client", "oauth2/register", "oauth2/update-client", "oauth2/client/rotate-secret"])
    expect([path, (await send(`/api/auth/${path}`, { client_name: "Claude", redirect_uris: ["https://evil.example/cb"], token_endpoint_auth_method: "none" }, { cookie })).status]).toEqual([path, 404]);
  expect(await admin(`SELECT count(*)::int AS n FROM auth."oauthClient" WHERE name = 'Claude'`)).toEqual([{ n: 0 }]);
});

it("A7: one address can't post without end", async () => {
  const shop = await makeShop(), cookie = await signIn(shop, "owner"), from = { cookie, headers: { "cf-connecting-ip": "203.0.113.9" } };
  let last = 0;
  // The limit is 60 in each minute of the clock, so when the minute turns halfway, it takes up to 121.
  for (let i = 0; i < 121 && last !== 429; i++) last = (await send("/api/settings/nothing", {}, from)).status;
  expect(last).toBe(429);
  expect((await visit("/healthz")).status).toBe(200);
}, 60_000);
