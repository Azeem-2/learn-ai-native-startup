// One test for each thing the security review of 2026-12-13 found. Each one failed before its fix.
import { describe, expect, it, vi } from "vitest";
import { Rules } from "../../src/ksor/rules.ts";
import { settingsAction } from "../../src/api/settings.ts";
import { chooseCompany, consent, signIn } from "../../src/api/site.ts";
import { chargeResults } from "../../src/billing/billing.ts";
import { answerRequest, reviewersOf } from "../../src/core/approvals.ts";
import { readUpTo } from "../../src/core/body.ts";
import { openDb } from "../../src/core/db.ts";
import { ops } from "../../src/ops/ops.ts";
import { sendForApproval, waitingRequests } from "../../src/tools/index.ts";
import { acceptOnce, companiesWithWork } from "../../src/workflows/events.ts";
import { closePass } from "../../src/workflows/close-steps.ts";
import { testCore } from "../support/core.ts";
import { admin, db, expense, makeShop, syntheticRules, type Shop } from "../support/seed.ts";

const noWindow = () => testCore({ rules: new Rules({ ...syntheticRules.set, documents: syntheticRules.set.documents.map((d) => ({ ...d, policies: d.policies.filter((p) => p.kind !== "match_window") })) }) });
const late = (id: string) => admin("UPDATE proposals SET created_at = now() - interval '10 minutes' WHERE id = $1", [id]);

describe("A1: nobody approves what was asked for them", () => {
  it("not when an AI app asked, though they may take it back, and someone else may approve", async () => {
    const shop = await makeShop(), c = testCore(), me = await shop.as("reviewer"), app = await shop.as("reviewer", "claude", "mcp");
    const ask = async (key: string) => (await c.core.door.command(app, "post_entry", expense("9000.00"), key)).proposalId!;
    const first = await ask("mcp-call-1");
    await expect(answerRequest(c.core, me, first, "approve")).rejects.toThrow("someone else must approve");
    expect(await reviewersOf(c.core, app)).toEqual([shop.people.owner]); // the only reviewer asked, so the owner is asked
    expect((await waitingRequests(c.core, me))[0]).toMatchObject({ request_id: first, yours: true });
    expect((await answerRequest(c.core, me, first, "reject", "my mistake")).status).toBe("rejected");
    expect((await answerRequest(c.core, await shop.as("owner"), await ask("mcp-call-2"), "approve")).status).toBe("committed");
  });
});

describe("A2: the clock for a stuck change starts when it starts", () => {
  it("leaves alone a change that began just now, however long ago it was asked for", async () => {
    const shop = await makeShop(), c = testCore();
    const r = await c.core.door.command(await shop.as("owner"), "post_entry", expense("9000.00"), "slow-call-1");
    await late(r.proposalId!);
    await admin("UPDATE proposals SET state = 'EXECUTING' WHERE id = $1", [r.proposalId]); // approved a moment ago, and still running
    await admin("INSERT INTO door_records (company_id, proposal_id, kind, actor, body, correlation_id) VALUES ($1,$2,'intent','user:x','{}','c')", [shop.id, r.proposalId]);
    expect(await c.core.door.reconcile(shop.id)).toEqual({ settled: 0, open: 0 });
    expect(await admin("SELECT state FROM proposals WHERE id = $1", [r.proposalId])).toEqual([{ state: "EXECUTING" }]);
  });
  it("and a change whose request was ended meanwhile is undone as a whole", async () => {
    const shop = await makeShop(), c = testCore(), r = await c.core.door.command(await shop.as("owner"), "post_entry", expense("9000.00"), "slow-call-2");
    const real = db.tx.bind(db), core = testCore({ db: { ...db, tx: (company, work) => real(company, (q) => work(async (sql, params) => {
      if (sql.startsWith("INSERT INTO entries")) await q("UPDATE proposals SET state = 'FAILED', result = '{\"message\":\"We checked, and nothing was changed.\"}' WHERE id = $1", [r.proposalId]); // as if the reconciler got there first
      return q(sql, params);
    })) } }).core;
    await answerRequest(core, await shop.as("reviewer"), r.proposalId!, "approve");
    expect(await admin("SELECT count(*)::int AS n FROM entries WHERE company_id = $1", [shop.id])).toEqual([{ n: 0 }]);
  });
});

it("A3: a question about cash never shows an entry with an owner-only line", async () => {
  const shop = await makeShop(), c = testCore(), secret = (await admin("SELECT code FROM accounts WHERE company_id = $1 AND owner_only LIMIT 1", [shop.id]))[0]!.code;
  const r = await c.core.door.command(await shop.as("owner"), "post_entry", { ...expense("3100.00"), memo: "Pay for March", counterparty: "One Employee", rule: null, lines: [{ account: secret, amount: "3100.00", currency: "USD" }, { account: "1000", amount: "-3100.00", currency: "USD" }] }, "payroll-0001");
  await c.core.door.answer(await secondOwner(shop), r.proposalId!, "approve");
  const ask = async (role: "viewer" | "reviewer" | "owner") => JSON.stringify((await c.use(await shop.as(role), "ask_books", { measure: "cash_change", from: "2026-01-01", to: "2026-12-31", group_by: "counterparty" })).data);
  expect(await ask("owner")).toContain("One Employee");
  for (const role of ["viewer", "reviewer"] as const) { expect(await ask(role)).not.toMatch(/One Employee|Pay for March|3100/); expect(await ask(role)).toContain("only the owner can see"); }
});
/** A second owner, so the first one's request has somebody to approve it. */
async function secondOwner(shop: Shop) {
  const id = `owner2_${shop.id}`;
  await admin(`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, $1, $2, true, now(), now())`, [id, `${id}@example.test`]);
  await admin(`INSERT INTO auth.member (id, "organizationId", "userId", role, "createdAt") VALUES (gen_random_uuid()::text, $1, $2, 'owner', now())`, [shop.id, id]);
  return { ...(await shop.as("owner")), userId: id };
}

describe("A5: an event isn't lost when we stop halfway", () => {
  it("a start that never finished is taken over later, and not before", async () => {
    const shop = await makeShop();
    await admin("INSERT INTO inbox (company_id, source, event_id) VALUES ($1,'t','e1')", [shop.id]); // started, then the Worker died
    await expect(acceptOnce(db, shop.id, "t", "e1", async () => "done")).rejects.toThrow("still");
    await admin("UPDATE inbox SET received_at = now() - interval '20 minutes' WHERE company_id = $1", [shop.id]);
    expect(await acceptOnce(db, shop.id, "t", "e1", async () => "done")).toBe("done");
    await admin("UPDATE inbox SET received_at = now() - interval '20 minutes' WHERE company_id = $1", [shop.id]);
    expect(await acceptOnce(db, shop.id, "t", "e1", async () => "again")).toBe(null); // finished is finished
  });
});

it("A6: an erasure that stopped halfway can be finished", async () => {
  const shop = await makeShop(), c = testCore();
  let fail = true;
  const stores = { stopWork: async () => undefined, endRuns: async () => 0, eraseConversation: async () => undefined, conversationIsEmpty: async () => true, eraseDraft: async () => undefined, forget: async () => undefined,
    signIn: async () => { if (fail) throw new Error("the sign-in database is down"); return []; } } as any;
  const url = new URL(`https://x.test/ops/companies/${shop.id}/erase`), key = "k".repeat(40);
  const erase = () => ops(new Request(url, { method: "POST", headers: { authorization: `Bearer ${key}`, "x-operator": "founder" } }), url, { core: c.core, stores, switches: {} as any, key }, async () => ({ confirm: shop.id, reason: "they asked us to" }));
  await expect(erase()).rejects.toThrow("down");
  fail = false;
  expect(await erase()).toMatchObject({ verified: true });
});

it("A8: after signing in, you stay on our site", async () => {
  const code = /const next=[^\n]*\}catch\{[^\n]*?\}\};/.exec(await signIn("").text())?.[0];
  expect(code).toBeTruthy();
  const next = (n: string | null) => new Function("location", `${code};return next()`)({ origin: "https://ledger.test", search: n === null ? "" : `?${new URLSearchParams({ next: n })}` }) as string;
  for (const bad of ["/\t/evil.example", "//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", null, "/\n/evil.example"]) expect(next(bad)).toBe("/app");
  expect(next("/approve/abc?x=1")).toBe("/approve/abc?x=1");
});

// Found on 2026-12-14 by connecting the real Claude. The sign-in library starts an AI app's sign-in again when the app's
// signed request comes with a call that renews the session, so the person was shown the same page for ever.
it("choosing a company for an AI app goes on to the next page, and doesn't start the sign-in again", async () => {
  const script = /<script[^>]*>([\s\S]*)<\/script>/.exec(await chooseCompany([{ id: "co_1", name: "Corner Shop" }], true).text())![1]!;
  const sent: { path: string; body: Record<string, unknown> }[] = [], button = { dataset: { id: "co_1" }, id: "c-co_1", disabled: false, click: undefined as undefined | ((e: object) => Promise<void>), addEventListener(_: string, f: (e: object) => Promise<void>) { this.click = f; } };
  const document = { getElementById: (id: string) => (id === button.id ? button : id === "status" ? { textContent: "" } : null), querySelectorAll: () => [button] };
  const location = { search: "?client_id=claude&sig=abc&ba_param=client_id", pathname: "/choose-company", origin: "https://ledger.test", href: "" };
  // The library's own rule: a signed request with a renewed session leads back here.
  const fetch = async (path: string, init: { body: string }) => { const body = JSON.parse(init.body); sent.push({ path, body }); return Response.json(path.endsWith("/continue") ? { redirect: true, url: "/consent" } : body.oauth_query ? { redirect: true, url: "/choose-company" } : { id: "co_1" }); };
  new Function("document", "location", "fetch", script)(document, location, fetch);
  void button.click!({ preventDefault() {}, currentTarget: button, target: button });
  await vi.waitFor(() => expect(location.href).not.toBe(""));
  expect(location.href).toBe("/consent");
  expect(sent.map((x) => [x.path, "oauth_query" in x.body])).toEqual([["/api/auth/organization/set-active", false], ["/api/auth/oauth2/continue", true]]);
});

it("A9: the database itself refuses a second bank line for one entry", async () => {
  const shop = await makeShop(), [e] = await admin("INSERT INTO entries (company_id, entry_date, memo, idempotency_key) VALUES ($1,'2026-03-05','m','k') RETURNING id", [shop.id]);
  const line = (n: number) => admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency, entry_id) VALUES ($1,$2,'2026-03-05','x',-1,'USD',$3)", [shop.id, `s${n}`, e!.id]);
  await line(1);
  await expect(line(2)).rejects.toThrow(/unique/);
});

it("A10: a body is read only up to its limit, whatever its header says", async () => {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({ pull: (c) => { sent += 1000; c.enqueue(new Uint8Array(1000)); } });
  await expect(readUpTo(new Request("https://x.test", { method: "POST", body, duplex: "half" } as RequestInit), 5000)).rejects.toMatchObject({ code: "INVALID_INPUT" });
  expect(sent).toBeLessThan(10_000);
  expect((await readUpTo(new Request("https://x.test", { method: "POST", body: "hello" }), 5)).length).toBe(5);
});

it("A12: the outbox never holds a link, only who to ask", async () => {
  const shop = await makeShop(), c = testCore(), r = await c.core.door.command(await shop.as("owner"), "post_entry", expense("9000.00"), "big-call-01");
  for (let i = 0; i < 2; i++) expect(await sendForApproval(c.core, await shop.as("owner"), r.proposalId!)).toBe(1);
  expect(await admin("SELECT body FROM outbox WHERE company_id = $1 AND topic = 'approval.requested'", [shop.id])).toEqual([{ body: { proposalId: r.proposalId, reviewerId: shop.people.reviewer } }]);
});

describe("found on staging, 2026-12-13: a close with no approved rules yet", () => {
  const book = (id: string, date: string, who: string) => admin("WITH e AS (INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,$2,'made up',$3,gen_random_uuid()::text) RETURNING id) INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) SELECT $1, id, n, a, m::numeric, 'USD' FROM e, (VALUES (1,'6300','900.00'),(2,'1000','-900.00')) v(n,a,m)", [id, date, who]);
  const bankLine = (id: string, date: string, who: string) => admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,$2::text,$2::text::date,$3,'-900.00','USD')", [id, date, who]);
  it("the same rent every month isn't a question when one entry has the same day and name", async () => {
    const shop = await makeShop(), c = noWindow();
    for (const d of ["2026-01-31", "2026-02-28"]) { await book(shop.id, d, "High Street Lets"); await bankLine(shop.id, d, "HIGH STREET  LETS"); }
    expect(await closePass(c.core, shop.id, "2026-01", "c1")).toMatchObject({ questions: 0, waiting: 1 });
  });
  it("and it stays a question when the day or the name differs, or two entries fit", async () => {
    const shop = await makeShop(), c = noWindow();
    for (const d of ["2026-01-31", "2026-01-31", "2026-02-28"]) await book(shop.id, d, "High Street Lets");
    await bankLine(shop.id, "2026-01-31", "High Street Lets");
    expect(await closePass(c.core, shop.id, "2026-01", "c1")).toMatchObject({ questions: 1, waiting: 0 });
    const other = await makeShop();
    for (const d of ["2026-01-31", "2026-02-28"]) await book(other.id, d, "High Street Lets");
    await bankLine(other.id, "2026-01-31", "Someone Else");
    expect(await closePass(c.core, other.id, "2026-01", "c1")).toMatchObject({ questions: 1, waiting: 0 });
  });
  it("asked for bank lines only, it never says that the books are empty", async () => {
    const shop = await makeShop(), c = noWindow(), me = await shop.as("reviewer");
    await book(shop.id, "2026-01-31", "High Street Lets"); await bankLine(shop.id, "2026-01-31", "High Street Lets");
    const r = await c.use(me, "list_transactions", { period: "2026-01", only: "unmatched" });
    expect(r.text).toContain("1 entry in the books (not listed here)");
    expect(r.data).toMatchObject({ entry_count: 1, entries: [] });
  });
  it("a match that waits for a reviewer is counted in its month, and only there", async () => {
    const shop = await makeShop(), c = noWindow(), me = await shop.as("reviewer");
    await book(shop.id, "2026-01-31", "High Street Lets"); await bankLine(shop.id, "2026-01-31", "High Street Lets");
    await closePass(c.core, shop.id, "2026-01", "c1");
    const count = async (m: string) => (await waitingRequests(c.core, me, m)).length;
    expect([await count("2026-01"), await count("2026-02")]).toEqual([1, 0]);
    expect((await c.use(me, "close_status", { period: "2026-01" })).data).toMatchObject({ waiting_approvals: 1, unmatched: 1 });
  });
});

it("an app may only read, unless the person ticks the box that lets it record", async () => {
  const page = (scopes: string[]) => consent({ client: "Claude", host: "claude.ai", redirect: "claude.ai", company: "Corner Shop", scopes }).text();
  expect(await page(["books:read", "offline_access"])).not.toContain("record entries");
  const html = await page(["openid", "books:read", "books:write"]), script = /<script[^>]*>([\s\S]*)<\/script>/.exec(html)![1]!, sent: Record<string, unknown>[] = [];
  expect(html).toMatch(/<input type="checkbox" id="write"(?! checked)[^>]*> Also let it record/);
  const buttons = Object.fromEntries(["yes", "write", "no"].map((id) => [id, { id, checked: false, dataset: {}, disabled: false, click: undefined as undefined | ((e: object) => unknown), addEventListener(_: string, f: (e: object) => unknown) { this.click = f; } }]));
  const location = { search: "?sig=abc&ba_param=client_id&client_id=claude", pathname: "/consent", href: "" };
  new Function("document", "location", "fetch", script)({ getElementById: (id: string) => buttons[id] ?? { textContent: "" }, querySelectorAll: () => [] }, location, async (_: string, init: { body: string }) => { sent.push(JSON.parse(init.body)); return Response.json({ redirect: true, url: "https://claude.ai/back" }); });
  for (const id of ["yes", "tick", "no"]) { const b = buttons[id === "tick" ? "yes" : id]!; buttons.write!.checked = id === "tick"; location.href = ""; void b.click!({ preventDefault() {}, currentTarget: b, target: b }); await vi.waitFor(() => expect(location.href).not.toBe("")); }
  expect(sent.map(({ accept, scope }) => [accept, scope])).toEqual([[true, "openid books:read"], [true, "openid books:read books:write"], [false, undefined]]);
});

// Found on 2026-12-14 inside the real Claude and ChatGPT: it said "Match a bank line to an entry", and not which.
it("a match that waits says which payment and which entry, and never names what only the owner may see", async () => {
  const shop = await makeShop(), c = noWindow(), me = await shop.as("reviewer"), secret = (await admin("SELECT code FROM accounts WHERE company_id = $1 AND owner_only LIMIT 1", [shop.id]))[0]!.code;
  const line = async (n: string) => (await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,$2,'2026-03-06',$2,'-900.00','USD') RETURNING id", [shop.id, n]))[0]!.id;
  const entry = async (who: string, account: string) => {
    const id = (await admin("INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,'2026-03-05','m',$2,$2) RETURNING id", [shop.id, who]))[0]!.id;
    await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,$3,900,'USD'),($1,$2,2,'1000',-900,'USD')", [shop.id, id, account]);
    return id;
  };
  const asker = await shop.as("owner", "bookkeeper");
  await c.core.door.command(asker, "match_bank_line", { bankLineId: await line("PAPER BARN 0042"), entryId: await entry("Paper Barn", "6100") }, "match-plain-1");
  await c.core.door.command(asker, "match_bank_line", { bankLineId: await line("TRANSFER"), entryId: await entry("One Employee", secret) }, "match-hidden-1");
  const [plain, owners] = (await waitingRequests(c.core, me)).map((r) => r.reasons.join(" "));
  expect(plain).toMatch(/^The bank line is 2026-03-06, PAPER BARN 0042, -900\.00 USD\. The entry is 2026-03-05, Paper Barn, 900\.00 USD\./);
  expect(owners).toContain("TRANSFER");
  expect(owners).not.toContain("One Employee");
});

// Found on 2026-12-14, when the real Claude said a closed month's spending couldn't be right. A deploy had changed the words of a
// reason, so the door refused four approved matches. The close took that as a "no", asked what each payment was, and booked it again.
describe("a match that went stale is asked again, and never booked twice", () => {
  const fill = async (entryDate = "2026-03-12") => {
    const shop = await makeShop(), c = noWindow();
    const [e] = await admin("INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,$2,'m','Paper Barn','e1') RETURNING id", [shop.id, entryDate]);
    await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,'6100',142.5,'USD'),($1,$2,2,'1000',-142.5,'USD')", [shop.id, e!.id]);
    const [l] = await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,'b1','2026-03-12','Paper Barn','-142.50','USD') RETURNING id", [shop.id]);
    return { shop, c, line: l!.id as string, pass: () => closePass(c.core, shop.id, "2026-03", "c1"), waiting: async () => waitingRequests(c.core, await shop.as("reviewer")), booked: async () => (await admin("SELECT id FROM entries WHERE company_id = $1", [shop.id])).length };
  };
  it("when its reasons changed before the answer, and when nobody answered in time", async () => {
    for (const how of ["reasons", "time"]) {
      const x = await fill();
      expect(await x.pass()).toMatchObject({ waiting: 1, questions: 0 });
      const [first] = await x.waiting();
      await admin(how === "time" ? "UPDATE proposals SET expires_at = now() - interval '1 hour' WHERE id = $1" : `UPDATE proposals SET result = '{"reasons":["Other words."],"rules":[]}' WHERE id = $1`, [first!.request_id]);
      expect((await answerRequest(x.c.core, await x.shop.as("reviewer"), first!.request_id, "approve")).status).toBe(how === "time" ? "expired" : "invalidated");
      expect(await x.pass()).toMatchObject({ waiting: 1, questions: 0 }); // the same match, with today's reasons
      const [again] = await x.waiting();
      expect(again!.request_id).not.toBe(first!.request_id);
      expect((await answerRequest(x.c.core, await x.shop.as("owner"), again!.request_id, "approve")).status).toBe("committed");
      expect(await x.pass()).toMatchObject({ remaining: 0 });
      expect(await x.booked()).toBe(1);
    }
  });
  it("a person's no still becomes a question, and then the reviewer is told the books already have it", async () => {
    const x = await fill("2026-03-10"); // two days apart, so it isn't the same date
    await x.pass();
    await answerRequest(x.c.core, await x.shop.as("reviewer"), (await x.waiting())[0]!.request_id, "reject", "not this one");
    expect(await x.pass()).toMatchObject({ waiting: 0, questions: 1 });
    await admin("UPDATE questions SET answer = 'paper', suggested_account = '6100', answered_at = now(), answered_by = 'user:x' WHERE company_id = $1", [x.shop.id]);
    expect(await x.pass()).toMatchObject({ waiting: 1 });
    expect((await x.waiting())[0]!.reasons.join(" ")).toContain("The books may already have this: 2026-03-10, Paper Barn, 142.50 USD, with no bank line yet. On that entry the name is the same. If it is the same payment, approving this would count it twice.");
  });
  it("of several entries with the same money, it names the one whose supplier and reference agree, and says when they don't", async () => {
    const x = await fill("2026-03-11"), other = async (key: string, date: string, who: string, memo: string) => {
      const [e] = await admin("INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,$2,$3,$4,$5) RETURNING id", [x.shop.id, date, memo, who, key]);
      await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,'6100',142.5,'USD'),($1,$2,2,'1000',-142.5,'USD')", [x.shop.id, e!.id]);
    };
    const post = async (key: string, memo: string, counterparty: string) => ((await x.c.core.door.command(await x.shop.as("owner", "bookkeeper"), "post_entry", { date: "2026-03-12", memo, counterparty, bankLineId: x.line, lines: [{ account: "6100", amount: "142.50", currency: "USD" }, { account: "1000", amount: "-142.50", currency: "USD" }] }, key)) as { reasons: string[]; proposalId: string });
    await other("e2", "2026-03-05", "PAPER BARN", "invoice INV-204"); await other("e3", "2026-03-06", "Bell Phone", "2026-03-06 bill 88123");
    const best = await post("several-01", "Payment INV-204", "Paper Barn");
    expect(best.reasons.join(" ")).toContain("2026-03-05, PAPER BARN, 142.50 USD, with no bank line yet. On that entry the name is the same and the reference number is the same.");
    await answerRequest(x.c.core, await x.shop.as("reviewer"), best.proposalId, "reject");
    expect((await post("several-02", "bill 99", "Someone Else")).reasons.join(" ")).toContain("On that entry the name is different."); // it still warns
  });
  it("and that warning never names what only the owner may see, or an entry that already has its bank line", async () => {
    const x = await fill(), post = async (key: string) => (await x.c.core.door.command(await x.shop.as("owner", "bookkeeper"), "post_entry", { date: "2026-03-12", memo: "m", counterparty: "Someone", bankLineId: x.line, lines: [{ account: "6100", amount: "142.50", currency: "USD" }, { account: "1000", amount: "-142.50", currency: "USD" }] }, key)) as { reasons: string[]; proposalId: string };
    await admin("UPDATE entry_lines SET account_code = '6900' WHERE company_id = $1 AND account_code = '6100'", [x.shop.id]);
    const hidden = await post("warn-call-1");
    expect(hidden.reasons.join(" ")).toContain("may already have this: 2026-03-12, 142.50 USD");
    expect(hidden.reasons.join(" ")).not.toContain("Paper Barn");
    await answerRequest(x.c.core, await x.shop.as("reviewer"), hidden.proposalId, "reject");
    await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency, entry_id) SELECT $1,'b2','2026-03-12','Paper Barn','-142.50','USD', id FROM entries WHERE company_id = $1", [x.shop.id]);
    expect((await post("warn-call-2")).reasons.join(" ")).not.toContain("already have this");
  });
});

// A match names two IDs and no date, so approving one woke nobody, and a close whose last open request was a match slept for three days.
describe("the close wakes whatever ended the wait", () => {
  const ready = async () => {
    const shop = await makeShop(), c = noWindow();
    const [e] = await admin("INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,'2026-04-02','m','Paper Barn','e1') RETURNING id", [shop.id]);
    await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,'6100',142.5,'USD'),($1,$2,2,'1000',-142.5,'USD')", [shop.id, e!.id]);
    const [l] = await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,'b1','2026-03-30','Paper Barn','-142.50','USD') RETURNING id", [shop.id]);
    return { shop, c, match: { bankLineId: l!.id as string, entryId: e!.id as string } };
  };
  it("a match approved or refused wakes the month of its bank line", async () => {
    for (const decision of ["approve", "reject"] as const) {
      const { shop, c, match } = await ready(), asked = await c.core.door.command(await shop.as("owner"), "match_bank_line", match, "wake-call-1");
      await answerRequest(c.core, await shop.as("reviewer"), asked.proposalId!, decision);
      expect(c.woken).toEqual([`${shop.id}:2026-03`]);
    }
  });
  it("an entry for a bank line of another month wakes both months", async () => {
    const { shop, c, match } = await ready(), asked = await c.core.door.command(await shop.as("owner"), "post_entry", { ...expense("9000.00"), date: "2026-04-01", bankLineId: match.bankLineId }, "wake-call-2");
    await answerRequest(c.core, await shop.as("reviewer"), asked.proposalId!, "reject");
    expect(c.woken.sort()).toEqual([`${shop.id}:2026-03`, `${shop.id}:2026-04`]);
  });
  it("a person who matches it themselves wakes it, and so does a change we settled later", async () => {
    const { shop, match } = await ready(), c = testCore();
    expect((await c.use(await shop.as("owner"), "match_bank_line", { bank_line_id: match.bankLineId, entry_id: match.entryId })).data.status).toBe("done");
    expect(c.woken).toEqual([`${shop.id}:2026-03`]);
    const r = await c.core.door.command(await shop.as("owner"), "post_entry", expense("9000.00"), "wake-call-3"), ended: unknown[] = [];
    await admin("UPDATE proposals SET state = 'OUTCOME_UNKNOWN' WHERE id = $1", [r.proposalId]);
    await late(r.proposalId!);
    expect(await c.core.door.reconcile(shop.id, 0, async (payload) => void ended.push(payload))).toEqual({ settled: 1, open: 0 });
    expect(ended).toMatchObject([{ date: expense("1.00").date }]);
  });
});

// The check that would have caught it: what our books say happened on the bank account, against the bank's own statement.
describe("the sign-off says what the bank's statement doesn't show", () => {
  const month = async (entries: [who: string, account: string, linked: boolean][], lines = true) => {
    const shop = await makeShop(), c = testCore(), { systemTenant } = await import("../../src/core/tenant.ts");
    for (const [i, [who, account, linked]] of entries.entries()) {
      const [e] = await admin("INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,'2026-03-12','m',$2,$3) RETURNING id", [shop.id, who, `e${i}`]);
      await admin("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,1,$3,142.5,'USD'),($1,$2,2,'1000',-142.5,'USD')", [shop.id, e!.id, account]);
      if (linked && lines) await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency, entry_id) VALUES ($1,$2,'2026-03-13',$3,'-142.50','USD',$4)", [shop.id, `b${i}`, who, e!.id]);
    }
    const r = await c.core.door.command(await systemTenant(db, shop.id, "monthly-close"), "close_period", { period: "2026-03" }, "close-check-1");
    return (r as { reasons: string[] }).reasons.join(" ");
  };
  it("names each entry with no bank line, such as a payment booked twice, and not one only the owner may see", async () => {
    const said = await month([["Paper Barn", "6100", true], ["Paper Barn", "6100", false], ["One Employee", "6900", false]]);
    expect(said).toContain("always needs the reviewer's sign-off");
    expect(said).toContain("2 entries on the bank account are not on the bank's statement: 2026-03-12, Paper Barn, 142.50 USD; and 1 that only the owner can see. Each one is either not paid yet or booked twice.");
    expect(said).not.toContain("One Employee");
  });
  it("says so when everything is there, and when there was no statement to check", async () => {
    expect(await month([["Paper Barn", "6100", true]])).toContain("Every entry on the bank account is also on the bank's statement.");
    expect(await month([["Paper Barn", "6100", false]], false)).toContain("No bank lines were added for this month, so nothing was checked against the bank.");
  });
});

describe("debt that bites at ten times the load", () => {
  it("B1: the minute schedule visits only companies with something to do", async () => {
    const quiet = await makeShop("Quiet"), busy = await makeShop("Busy"), stuck = await makeShop("Stuck"), c = testCore();
    await admin("INSERT INTO outbox (company_id, topic, body, correlation_id) VALUES ($1,'x','{}','c')", [busy.id]);
    const r = await c.core.door.command(await stuck.as("owner"), "post_entry", expense("9000.00"), "stuck-call-1");
    await admin("UPDATE outbox SET sent_at = now() WHERE company_id = $1", [stuck.id]);
    expect(await companiesWithWork(db)).not.toContain(stuck.id);
    await admin("UPDATE proposals SET state = 'OUTCOME_UNKNOWN' WHERE id = $1", [r.proposalId]);
    const ids = await companiesWithWork(db);
    expect([ids.includes(quiet.id), ids.includes(busy.id), ids.includes(stuck.id)]).toEqual([false, true, true]);
  });
  it("B4: one pass of a close asks each reviewer once, however many lines wait", async () => {
    const shop = await makeShop(), c = testCore();
    for (let i = 0; i < 4; i++) await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,$2,'2026-03-05',$3,'-9000.00','USD')", [shop.id, `l${i}`, "PAPER BARN"]);
    const pass = await closePass(c.core, shop.id, "2026-03", "c1");
    expect(pass.waiting).toBe(4);
    await closePass(c.core, shop.id, "2026-03", "c1");
    expect(await admin("SELECT topic, body->>'count' AS n FROM outbox WHERE company_id = $1 AND topic LIKE 'approval%'", [shop.id])).toEqual([{ topic: "approvals.waiting", n: "4" }]);
  });
  it("B3: a big month is done in steps of a hundred lines, and says when there is more", async () => {
    const shop = await makeShop(), c = testCore();
    await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) SELECT $1, 'l' || n, '2026-03-05', 'UNKNOWN ' || n, -n, 'USD' FROM generate_series(1, 130) n", [shop.id]);
    expect(await closePass(c.core, shop.id, "2026-03", "c1")).toMatchObject({ questions: 100, more: true });
    expect(await closePass(c.core, shop.id, "2026-03", "c1")).toMatchObject({ questions: 130, more: false, remaining: 130 });
  });
  it("B5: a question covers at most three years", async () => {
    const shop = await makeShop(), c = testCore();
    await expect(c.use(await shop.as("owner"), "ask_books", { measure: "spending", from: "1900-01-01", to: "2026-12-31" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
  it("B9: a query that hangs is ended by the database", async () => {
    const [row] = await openDb(process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:54330/postgres").lookup((q) => q("SELECT current_setting('statement_timeout') AS s, current_setting('idle_in_transaction_session_timeout') AS i"));
    expect(row).toEqual({ s: "15s", i: "30s" });
  });
  it("an accepted month whose report may have arrived long ago is never reported blindly again", async () => {
    const shop = await makeShop(), c = testCore();
    await admin("INSERT INTO billing_accounts (company_id, customer_ref) VALUES ($1,'cus_1')", [shop.id]);
    await admin("INSERT INTO billable_results (company_id, id, accepted_by, price, currency, reported_at) VALUES ($1,'close:2026-03','r','49.00','USD', now() - interval '2 days')", [shop.id]);
    await chargeResults(c.core, shop.id);
    expect(c.paid.calls()).toBe(0); // the processor only remembers an ID for about a day, so a person checks
  });
  it("a statement file is refused while a bank feed brings the same lines", async () => {
    const shop = await makeShop(), c = testCore(), owner = await shop.as("owner");
    await admin("INSERT INTO connections (company_id, kind, account_ref, sealed, connected_by) VALUES ($1,'bank-feed','x','x','x')", [shop.id]);
    await expect(settingsAction(c.core, owner, "bank-file", { text: "Date,Description,Amount\n2026-03-05,Coffee,-3.00", dates: "yyyy-mm-dd" })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
