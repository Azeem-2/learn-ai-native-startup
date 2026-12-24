// What only an outside accounting system can do to us: lose answers, rotate tokens, be busy, answer for someone
// else, and be changed by an accountant behind our back. The vendor here is simulated (test/support/vendor.ts).
import { beforeEach, describe, expect, it } from "vitest";
import { asAgent } from "../../src/core/tenant.ts";
import { Door } from "../../src/dsor/door.ts";
import { CAPABILITIES, externalLedger } from "../../src/dsor/external.ts";
import { VENDOR } from "../../src/dsor/vendor-client.ts";
import { connectBooks, connectState, useOurBooks } from "../../src/platform/books.ts";
import { closePass } from "../../src/workflows/close-steps.ts";
import { testCore } from "../support/core.ts";
import { admin, db, expense, makeShop, syntheticRules } from "../support/seed.ts";
import { Vendor } from "../support/vendor.ts";

let vendor: Vendor;
beforeEach(() => { vendor = new Vendor(); });
const march = { from: "2026-03-01", to: "2026-03-31" }, back = "https://ledger.test/connect/books";
async function setup(name = "Shop") {
  const shop = await makeShop(name, VENDOR), account = await vendor.connect(shop.id), books = vendor.books.get(account)!;
  const door = new Door({ db, rules: syntheticRules, adapters: { [VENDOR]: externalLedger(vendor.settings) } });
  return { shop, account, books, door, worker: asAgent(await shop.as("owner"), "bookkeeper") };
}
const posts = () => vendor.seen.filter((r) => r.method === "POST" && r.path.endsWith("/journal"));

describe("an answer that never arrives", () => {
  it.each([["after the work was done", "after", "committed", 1], ["before it arrived", "before", "failed", 0], ["with a server error", "error", "failed", 0]] as const)("%s: unknown, never sent again, then settled by looking it up", async (_n, when, settled, entries) => {
    const { shop, door, books, worker } = await setup();
    vendor.failNext = when;
    const r = await door.command(worker, "post_entry", expense("42.50"), "job-00001");
    expect(r.status).toBe("outcome_unknown");
    expect((await door.command(worker, "post_entry", expense("42.50"), "job-00001")).status).toBe("outcome_unknown"); // asking again doesn't post again
    expect(posts()).toHaveLength(1);
    expect(await door.reconcile(shop.id, 0)).toEqual({ settled: 1, open: 0 });
    expect((await door.status(worker, r.proposalId!)).status).toBe(settled);
    expect(books.entries).toHaveLength(entries);
    expect(posts()).toHaveLength(1);
  });
  it("stays open, for a person, when the lookup fails too", async () => {
    const { shop, door, worker } = await setup();
    vendor.failNext = "after";
    const r = await door.command(worker, "post_entry", expense("42.50"), "job-00001");
    vendor.failNext = "wrong";
    expect(await door.reconcile(shop.id, 0)).toEqual({ settled: 0, open: 1 });
    expect((await door.status(worker, r.proposalId!)).status).toBe("outcome_unknown");
  });
  it("finishes the link to the bank line it was posting, and frees it when nothing was posted", async () => {
    const { shop, door, worker } = await setup(), owner = await shop.as("owner");
    await door.command(owner, "import_bank_lines", { lines: [{ sourceId: "b1", date: "2026-03-10", description: "Paper Barn", amount: "-42.50", currency: "USD" }] }, "import-0001");
    const line = async () => (await door.read(owner, "list_transactions", (p, t) => p.listBankLines(t, march))).data[0]!;
    const input = { ...expense("42.50"), bankLineId: (await line()).id };
    vendor.failNext = "before";
    await door.command(worker, "post_entry", input, "job-00001");
    await door.reconcile(shop.id, 0);
    expect((await line()).entryId).toBeNull();
    vendor.failNext = "after";
    await door.command(worker, "post_entry", input, "job-00002");
    await door.reconcile(shop.id, 0);
    expect((await line()).entryId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await admin("SELECT count(*)::int AS n FROM external_matches WHERE company_id = $1", [shop.id])).toEqual([{ n: 1 }]);
  });
});

describe("a read that fails while we decide", () => {
  it("changes nothing, and lets go of the bank line after a while", async () => {
    const { shop, door, worker, books } = await setup(), owner = await shop.as("owner");
    await door.command(owner, "import_bank_lines", { lines: [{ sourceId: "b1", date: "2026-03-10", description: "Paper Barn", amount: "-42.50", currency: "USD" }] }, "import-0001");
    const [line] = (await door.read(owner, "list_transactions", (p, t) => p.listBankLines(t, march))).data, input = { ...expense("42.50"), bankLineId: line!.id };
    vendor.busyFor = 4;
    await expect(door.command(worker, "post_entry", input, "job-00001")).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect((await door.command(owner, "post_entry", input, "job-00002"))).toMatchObject({ status: "denied", code: "CONFLICT" }); // the first one may still be running
    await door.reconcile(shop.id, 0);
    expect((await door.command(owner, "post_entry", input, "job-00003")).status).toBe("committed");
    expect(books.entries).toHaveLength(1);
  });
});

describe("the connection", () => {
  it("refreshes an expired token once, keeps the new one sealed, and works with it", async () => {
    const { shop, door } = await setup(), t = await shop.as("owner"), sealed = async () => (await admin("SELECT sealed FROM connections WHERE company_id = $1", [shop.id]))[0]!.sealed as string, before = await sealed();
    vendor.expire();
    for (let i = 0; i < 2; i++) await door.read(t, "list_accounts", (p, me) => p.listAccounts(me));
    expect(vendor.seen.filter((r) => r.path === "/oauth/token")).toHaveLength(2); // connecting, then one refresh
    expect(await sealed()).not.toBe(before);
    expect(await sealed()).not.toMatch(/at-|rt-/);
  });
  it("one company's token never opens another's books, even when its row is copied", async () => {
    const a = await setup("A"), b = await setup("B");
    await a.door.command(a.worker, "post_entry", expense("42.50"), "job-00001");
    const [row] = await admin("SELECT account_ref, sealed FROM connections WHERE company_id = $1", [a.shop.id]), list = async () => (await b.door.read(await b.shop.as("owner"), "list_transactions", (p, t) => p.listEntries(t, march))).data;
    expect(await list()).toEqual([]);
    await admin("UPDATE connections SET account_ref = $2 WHERE company_id = $1", [b.shop.id, row!.account_ref]); // B's token with A's account
    await expect(list()).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await admin("UPDATE connections SET account_ref = $2, sealed = $3 WHERE company_id = $1", [b.shop.id, row!.account_ref, row!.sealed]); // A's whole row
    await expect(list()).rejects.toThrow(); // it was sealed for A
  });
  it("an answer from another account is never believed", async () => {
    const { door, worker, books } = await setup();
    vendor.failNext = "wrong";
    await expect(door.read(worker, "list_accounts", (p, t) => p.listAccounts(t))).rejects.toThrow("another account");
    expect(books.entries).toEqual([]);
  });
  it("waits as long as the vendor asks when it is busy, and gives up without posting", async () => {
    const { door, worker, books } = await setup();
    await door.read(worker, "list_accounts", (p, t) => p.listAccounts(t));
    vendor.busyFor = 2;
    expect((await door.command(worker, "post_entry", expense("42.50"), "job-00001")).status).toBe("committed");
    expect(vendor.waited).toEqual([3000, 3000]);
    vendor.busyFor = 100;
    await expect(door.command(worker, "post_entry", expense("12.50"), "job-00002")).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect(books.entries).toHaveLength(1);
  });
});

describe("an accountant who works in the vendor's own app", () => {
  it("closes the month there: we read that just before posting, and post nothing", async () => {
    const { door, worker, books } = await setup();
    books.closed = "2026-03-31";
    expect(await door.command(worker, "post_entry", expense("42.50"), "job-00001")).toMatchObject({ status: "denied", message: expect.stringContaining("closed") });
    expect(books.entries).toEqual([]);
  });
  it("posts an entry there: we see it, and a second one like it goes to a person", async () => {
    const { door, worker, books } = await setup();
    books.entries.push({ id: "77", date: "2026-03-10", memo: "by hand", name: "Paper Barn", currency: "USD", attachment: null, lines: [{ account: "6100", side: "Debit", amount: "42.50" }, { account: "1000", side: "Credit", amount: "42.50" }] });
    expect(await door.command(worker, "post_entry", expense("42.50"), "job-00001")).toMatchObject({ status: "needs_approval", reasons: [expect.stringContaining("duplicate")] });
  });
  it("adds a payroll account there: only the owner sees it here", async () => {
    const { door, shop, books } = await setup();
    books.accounts = [...books.accounts, { code: "6950", name: "Staff wages", kind: "expense", ownerOnly: false }];
    const { data } = await door.read(await shop.as("viewer"), "list_accounts", (p, t) => p.listAccounts(t));
    expect(data.filter((a) => a.ownerOnly).map((a) => a.code)).toEqual(["6900", "6950"]);
  });
});

describe("moving the books", () => {
  it("only the owner who started it finishes it, and not while a request is open", async () => {
    const shop = await makeShop(), c = testCore({ adapters: { "native-neon": (await import("../../src/dsor/native-neon.ts")).nativeNeon, [VENDOR]: externalLedger(vendor.settings) } }), owner = await shop.as("owner"), account = vendor.account();
    await expect(connectState(c.core, await shop.as("reviewer"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    const go = (state: string, t = owner) => connectBooks(c.core, vendor.settings, t, { code: vendor.allow(account), state, redirectUri: back });
    await expect(go(await connectState(c.core, await (await makeShop("B")).as("owner")))).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const open = await c.core.door.command(owner, "post_entry", expense("900.00"), "before-001");
    await expect(go(await connectState(c.core, owner))).rejects.toMatchObject({ code: "CONFLICT" });
    await c.core.door.answer(await shop.as("reviewer"), open.proposalId!, "reject", "moving first");
    await go(await connectState(c.core, owner));
    expect((await c.use(owner, "post_entries", { entry: expense("42.50") })).data.status).toBe("done");
    expect(vendor.books.get(account)!.entries).toHaveLength(1);
    await useOurBooks(c.core, owner);
    expect((await admin("SELECT count(*)::int AS n FROM connections WHERE company_id = $1", [shop.id]))[0]!.n).toBe(0);
    expect((await admin("SELECT action FROM audit_log WHERE company_id = $1 AND action = 'books.moved'", [shop.id]))).toHaveLength(2);
  });
  it("a whole month closes on the vendor's books with the same tools and the same steps", async () => {
    const { shop, books } = await setup(), c = testCore({ adapters: { [VENDOR]: externalLedger(vendor.settings) } });
    await c.core.door.command(await shop.as("owner"), "import_bank_lines", { lines: [["b1", "Paper Barn", "-42.50"], ["b2", "Card Settlements", "150.00"], ["b3", "Cloud Hosting Co", "-30.00"]].map(([sourceId, description, amount]) => ({ sourceId, description, amount, date: "2026-03-10", currency: "USD" })) }, "import-0001");
    await closePass(c.core, shop.id, "2026-03", "c");
    expect(books.entries.map((e) => e.name).sort()).toEqual(["Card Settlements", "Cloud Hosting Co", "Paper Barn"]);
    const { systemTenant } = await import("../../src/core/tenant.ts"), r = await c.core.door.command(await systemTenant(db, shop.id, "monthly-close"), "close_period", { period: "2026-03" }, "close:2026-03:1");
    expect(books.closed).toBeNull(); // a person signs it off first
    expect((await c.core.door.answer(await shop.as("reviewer"), r.proposalId!, "approve")).status).toBe("committed");
    expect(books.closed).toBe("2026-03-31");
  });
  it("says what it can't do", () => expect([CAPABILITIES.idempotency_key, CAPABILITIES.outcome_lookup, CAPABILITIES.gaps.length]).toEqual([true, true, 4]));
});
