// The governed door. Each test names the DSoR 1.4.0 requirement it checks. They don't claim full conformance.
import { describe, expect, it } from "vitest";
import { Rules } from "../../src/ksor/rules.ts";
import { asAgent, recheck, systemTenant } from "../../src/core/tenant.ts";
import { Door, type DoorResult } from "../../src/dsor/door.ts";
import { FakeLedger } from "../../src/dsor/fake.ts";
import { externalLedger } from "../../src/dsor/external.ts";
import { nativeNeon } from "../../src/dsor/native-neon.ts";
import { Vendor } from "../support/vendor.ts";
import { CHART, admin, db, expense, makeShop, noRules, syntheticRules } from "../support/seed.ts";

const vendor = new Vendor();
const march = { from: "2026-03-01", to: "2026-03-31" };
const records = (company: string, kind?: string) => admin(`SELECT kind, actor, body, proposal_id FROM door_records WHERE company_id = $1 ${kind ? `AND kind = '${kind}'` : ""} ORDER BY seq`, [company]);
const idOf = (r: DoorResult) => r.proposalId!;
const inAccount = (account: string, currency = "USD") => ({ lines: [{ account, amount: "5.00", currency }, { account: "1000", amount: "-5.00", currency }] });

describe.each(["native-neon", "fake", "simulated-vendor"])("the door over %s", (adapter) => {
  const setup = async (rules = syntheticRules) => {
    const fake = new FakeLedger(CHART), shop = await makeShop("Shop", adapter);
    if (adapter === "simulated-vendor") await vendor.connect(shop.id);
    const door = new Door({ db, rules, adapters: { "native-neon": nativeNeon, fake: () => fake, "simulated-vendor": externalLedger(vendor.settings) } });
    const entries = async () => (await door.read(await shop.as("viewer"), "list_transactions", (p, t) => p.listEntries(t, march))).data;
    const worker = asAgent(await shop.as("owner"), "bookkeeper");
    return { fake, shop, door, entries, worker };
  };

  it("DSOR-EXE-02: posts what a current rule allows, and records the decision and the rule's version", async () => {
    const { shop, door, entries, worker } = await setup();
    const r = await door.command(worker, "post_entry", expense("42.50"), "job-0001");
    expect(r).toMatchObject({ status: "committed", rules: [{ document: "test/posting-limit.md" }, { document: "test/categories.md" }] });
    expect((await records(shop.id)).map((x) => x.kind)).toEqual(["decision", "intent", "outcome"]);
    expect((await records(shop.id, "decision"))[0]).toMatchObject({ actor: "agent:bookkeeper", body: { outcome: "ALLOW", on_behalf_of: shop.people.owner } });
    expect(await entries()).toHaveLength(1);
  });
  it("DSOR-EXE-02: records a refusal too, whether of permission or of input", async () => {
    const { shop, door, entries } = await setup();
    expect(await door.command(await shop.as("viewer"), "post_entry", expense("10.00"), "job-0001")).toMatchObject({ status: "denied", code: "FORBIDDEN" });
    expect(await door.command(await shop.as("owner"), "post_entry", expense("10.001239"), "job-0002")).toMatchObject({ status: "denied", code: "INVALID_INPUT" });
    expect((await records(shop.id)).map((x) => [x.kind, x.body.outcome, x.body.code])).toEqual([["decision", "DENY", "FORBIDDEN"], ["decision", "DENY", "INVALID_INPUT"]]);
    expect(await entries()).toHaveLength(0);
  });
  it("asks a person about everything while no rule is approved", async () => {
    const { door, entries, worker } = await setup(noRules);
    const r = await door.command(worker, "post_entry", expense("0.01"), "job-0001");
    expect(r).toMatchObject({ status: "needs_approval", reasons: ["No approved rule says what may be posted without a person.", "No approved rule gives this category."] });
    expect(await entries()).toHaveLength(0);
  });
  it.each([
    ["an amount over the limit", expense("200.01"), "over the limit"],
    ["a category no rule gives", expense("5.00", { counterparty: "Mystery Ltd" }), "No approved rule gives this category"],
    ["a category the rule doesn't give", expense("5.00", inAccount("6200")), "No approved rule gives this category"],
    ["another currency", expense("5.00", inAccount("6100", "EUR")), "keeps its books in USD"],
    ["a made-up rule", expense("5.00", { rule: { document: "test/invented.md", version: "1" } }), "not an approved, current rule"],
  ])("waits for a person: %s", async (_why, entry, reason) => {
    const { door, worker } = await setup();
    const r = await door.command(worker, "post_entry", entry, "job-0001");
    expect(r).toMatchObject({ status: "needs_approval", reasons: expect.arrayContaining([expect.stringContaining(reason)]) });
  });
  it("a rule for one country works only for a company in it, and a company with no country gets the ones that hold everywhere", async () => {
    const local = new Rules({ ...syntheticRules.set, documents: syntheticRules.set.documents.map((d) => ({ ...d, policies: [...d.policies, { kind: "applies_in" as const, country: "PK" }] })) });
    for (const [country, status] of [["PK", "committed"], ["DE", "needs_approval"], [null, "needs_approval"]] as const) {
      const { door, shop, worker } = await setup(local);
      await admin("UPDATE companies SET country = $2 WHERE company_id = $1", [shop.id, country]);
      expect([country, (await door.command(await recheck(db, worker), "post_entry", expense("42.50"), "job-0001")).status]).toEqual([country, status]);
    }
  });
  it("tells the reviewer when an entry takes another one back out of the books", async () => {
    const { door, worker } = await setup();
    const real = expense("42.50"), back = { ...real, memo: "correction", lines: real.lines.map((l) => ({ ...l, amount: l.amount.startsWith("-") ? l.amount.slice(1) : `-${l.amount}` })) };
    await door.command(worker, "post_entry", real, "job-0001");
    const r = await door.command(worker, "post_entry", back, "job-0002"), reasons = r.status === "needs_approval" ? r.reasons.join(" ") : "";
    expect([r.status, reasons]).toEqual(["needs_approval", expect.stringMatching(/takes back .*Paper Barn.*42\.50 USD.*out of the books/)]);
    expect(reasons).not.toContain("duplicate");
  });
  it("flags a possible duplicate instead of posting it", async () => {
    const { door, entries, worker } = await setup();
    await door.command(worker, "post_entry", expense("42.50"), "job-0001");
    expect(await door.command(worker, "post_entry", expense("42.50"), "job-0002")).toMatchObject({ status: "needs_approval", reasons: [expect.stringContaining("duplicate")] });
    expect(await entries()).toHaveLength(1);
  });

  it("DSOR-IDM-01c: a repeated key returns the first result and does nothing again", async () => {
    const { door, entries, worker } = await setup();
    const first = await door.command(worker, "post_entry", expense("42.50"), "job-0001");
    expect(await door.command(worker, "post_entry", expense("42.50"), "job-0001")).toEqual(first);
    const many = await Promise.all(Array.from({ length: 5 }, () => door.command(worker, "post_entry", expense("7.00"), "job-0002")));
    expect(new Set(many.map(idOf)).size).toBe(1);
    expect(await entries()).toHaveLength(2);
  });
  it("DSOR-IDM-01d: refuses a used key with different content", async () => {
    const { door, worker } = await setup();
    await door.command(worker, "post_entry", expense("42.50"), "job-0001");
    expect(await door.command(worker, "post_entry", expense("43.50"), "job-0001")).toMatchObject({ status: "denied", code: "IDEMPOTENCY_CONFLICT" });
  });
  it("DSOR-EXC-01: refuses a second request for the same bank line while one is waiting", async () => {
    const { shop, door, worker } = await setup();
    await door.command(await shop.as("owner"), "import_bank_lines", { lines: [{ sourceId: "b1", date: "2026-03-10", description: "PAPER BARN", amount: "-500.00", currency: "USD" }] }, "import-01");
    const line = (await door.read(worker, "list_bank_lines", (p, x) => p.listBankLines(x, march))).data[0]!;
    expect(await door.command(worker, "post_entry", expense("500.00", { bankLineId: line.id }), "job-0001")).toMatchObject({ status: "needs_approval" });
    expect(await door.command(worker, "post_entry", expense("500.00", { bankLineId: line.id }), "job-0002")).toMatchObject({ status: "denied", code: "CONFLICT" });
  });

  it("DSOR-APR-05: a reviewer approves, once; an agent, a viewer, a program and the asker can't", async () => {
    const { shop, door, entries, worker } = await setup();
    const id = idOf(await door.command(worker, "post_entry", expense("900.00"), "job-0001"));
    await expect(door.answer(asAgent(await shop.as("reviewer"), "bookkeeper"), id, "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(door.answer(await shop.as("viewer"), id, "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(door.answer(await systemTenant(db, shop.id, "close"), id, "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await entries()).toHaveLength(0);
    const r = await door.answer(await shop.as("reviewer"), id, "approve");
    expect(r.status).toBe("committed");
    expect(await door.answer(await shop.as("reviewer"), id, "approve")).toEqual(r);
    expect(await entries()).toHaveLength(1);
    expect((await records(shop.id)).map((x) => x.kind)).toEqual(["decision", "approval", "decision", "intent", "outcome"]);

    const own = idOf(await door.command(await shop.as("reviewer"), "post_entry", expense("901.00"), "job-0002"));
    await expect(door.answer(await shop.as("reviewer"), own, "approve")).rejects.toThrow("someone else must approve");
  });
  it("a rejection changes nothing, and approving later can't undo it", async () => {
    const { shop, door, entries, worker } = await setup();
    const id = idOf(await door.command(worker, "post_entry", expense("900.00"), "job-0001"));
    expect(await door.answer(await shop.as("reviewer"), id, "reject", "Wrong supplier")).toMatchObject({ status: "rejected", message: "Wrong supplier" });
    expect((await door.answer(await shop.as("reviewer"), id, "approve")).status).toBe("rejected");
    expect(await entries()).toHaveLength(0);
  });
  it("DSOR-APR-04a: an approval that comes too late changes nothing", async () => {
    const { shop, door, entries, worker } = await setup();
    const id = idOf(await door.command(worker, "post_entry", expense("900.00"), "job-0001"));
    await admin("UPDATE proposals SET expires_at = now() - interval '1 minute' WHERE id = $1", [id]);
    expect((await door.answer(await shop.as("reviewer"), id, "approve")).status).toBe("expired");
    expect(await entries()).toHaveLength(0);
  });
  it("DSOR-APR-03c: checks again at approval, and stops if the payload changed or the asker lost their rights", async () => {
    const { shop, door, entries, worker } = await setup();
    const one = idOf(await door.command(worker, "post_entry", expense("900.00"), "job-0001")), two = idOf(await door.command(worker, "post_entry", expense("901.00"), "job-0002"));
    await admin(`UPDATE proposals SET payload = jsonb_set(payload, '{memo}', '"tampered"') WHERE id = $1`, [one]);
    expect((await door.answer(await shop.as("reviewer"), one, "approve")).status).toBe("invalidated");
    await admin(`DELETE FROM auth.member WHERE "userId" = $1`, [shop.people.owner]);
    expect((await door.answer(await shop.as("reviewer"), two, "approve")).status).toBe("invalidated");
    expect(await entries()).toHaveLength(0);
  });
  it("a member who was removed is refused on the next request", async () => {
    const { shop, door } = await setup(), t = await shop.as("owner");
    await admin(`DELETE FROM auth.member WHERE "userId" = $1`, [shop.people.owner]);
    expect(await door.command(t, "post_entry", expense("5.00"), "job-0001")).toMatchObject({ status: "denied", code: "FORBIDDEN" });
    await expect(door.read(t, "list_transactions", (p, x) => p.listEntries(x, march))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("closes a month only with a sign-off, and only when every bank line has an entry", async () => {
    const { shop, door } = await setup(), robot = await systemTenant(db, shop.id, "monthly-close");
    await door.command(robot, "import_bank_lines", { lines: [{ sourceId: "b1", date: "2026-03-10", description: "PAPER BARN", amount: "-42.50", currency: "USD" }] }, "import-01");
    expect(await door.command(robot, "close_period", { period: "2026-03" }, "close-0001")).toMatchObject({ status: "denied", message: expect.stringContaining("1 bank line has no entry yet") });
    const line = (await door.read(robot, "list_bank_lines", (p, x) => p.listBankLines(x, march))).data[0]!;
    expect((await door.command(robot, "post_entry", expense("42.50", { bankLineId: line.id }), "job-0001")).status).toBe("committed");
    const close = await door.command(robot, "close_period", { period: "2026-03" }, "close-0002");
    expect(close.status).toBe("needs_approval");
    expect((await door.answer(await shop.as("reviewer"), idOf(close), "approve")).status).toBe("committed");
    expect(await door.command(robot, "post_entry", expense("1.00"), "job-0002")).toMatchObject({ status: "denied", message: expect.stringContaining("closed") });
  });
  it("another company can't see, approve or repeat a request, or use this company's file", async () => {
    const { shop, door, worker } = await setup(), other = await makeShop("Other", adapter);
    const id = idOf(await door.command(worker, "post_entry", expense("900.00"), "job-0001"));
    await expect(door.answer(await other.as("reviewer"), id, "approve")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(door.status(await other.as("owner"), id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const file = { objectKey: `company/${shop.id}/receipt`, sha256: "e".repeat(64), contentType: "image/png" };
    expect(await door.command(await other.as("owner"), "attach_document", file, "file-0001")).toMatchObject({ status: "denied" });
  });
});

describe("when the books lose the connection", () => {
  const setup = async () => {
    const fake = new FakeLedger(CHART), shop = await makeShop("Shop", "fake");
    const door = new Door({ db, rules: syntheticRules, adapters: { fake: () => fake } });
    return { fake, shop, door, worker: asAgent(await shop.as("owner"), "bookkeeper") };
  };
  it.each(["before", "after"] as const)("DSOR-UNK-01b, 02 and 04: connection lost %s the work: it says unknown, never repeats, and settles by asking", async (when) => {
    const { fake, shop, door, worker } = await setup();
    fake.failNext = when;
    const r = await door.command(worker, "post_entry", expense("42.50"), "job-0001");
    expect(r).toMatchObject({ status: "outcome_unknown", message: expect.stringContaining("Don't send it again") });
    expect((await door.command(worker, "post_entry", expense("42.50"), "job-0001")).status).toBe("outcome_unknown");
    const posted = when === "after" ? 1 : 0;
    expect(await fake.listEntries(worker, march)).toHaveLength(posted);
    expect(await admin("SELECT topic FROM outbox WHERE company_id = $1", [shop.id])).toEqual([{ topic: "post_entry.outcome_unknown" }]);
    expect(await door.reconcile(shop.id, 0)).toEqual({ settled: 1, open: 0 });
    expect((await door.command(worker, "post_entry", expense("42.50"), "job-0001")).status).toBe(posted ? "committed" : "failed");
    expect(await fake.listEntries(worker, march)).toHaveLength(posted);
  });
  it("DSOR-EXE-04b: a crash after the work and before its record is unknown, not a failure, and is never repeated", async () => {
    const { fake, shop, door, worker } = await setup();
    await door.command(worker, "post_entry", expense("42.50"), "job-0001");
    await admin("UPDATE proposals SET state = 'EXECUTING', result = NULL WHERE company_id = $1", [shop.id]); // as if the process died here
    expect((await door.command(worker, "post_entry", expense("42.50"), "job-0001")).status).toBe("outcome_unknown");
    await door.reconcile(shop.id, 0);
    expect((await door.command(worker, "post_entry", expense("42.50"), "job-0001")).status).toBe("committed");
    expect(await fake.listEntries(worker, march)).toHaveLength(1);
  });
});

describe("the evidence", () => {
  it.each(["door_records", "audit_log", "case_records", "usage_rows"])("the app can't change or delete %s", async (table) => {
    const shop = await makeShop();
    await expect(db.tx(shop.id, (q) => q(`UPDATE ${table} SET company_id = company_id`))).rejects.toThrow("permission denied");
    await expect(db.tx(shop.id, (q) => q(`DELETE FROM ${table}`))).rejects.toThrow("permission denied");
  });
  it("the app can't change a request's payload", async () => {
    const shop = await makeShop();
    await expect(db.tx(shop.id, (q) => q("UPDATE proposals SET payload = '{}'"))).rejects.toThrow("permission denied");
  });
});
