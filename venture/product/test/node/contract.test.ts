// The contract every ledger adapter must keep. A new adapter joins the list and must pass unchanged.
import { describe, expect, it } from "vitest";
import { FakeLedger } from "../../src/dsor/fake.ts";
import { externalLedger } from "../../src/dsor/external.ts";
import { nativeNeon } from "../../src/dsor/native-neon.ts";
import { PortRefused, type LedgerPort, type NewEntry } from "../../src/dsor/port.ts";
import { CHART, db, makeShop } from "../support/seed.ts";
import { Vendor } from "../support/vendor.ts";

const vendor = new Vendor();
const adapters: [string, () => LedgerPort][] = [["native-neon", () => nativeNeon(db)], ["fake", () => new FakeLedger(CHART)],
  ["simulated-vendor", () => externalLedger(vendor.settings)(db)]];
const march = { from: "2026-03-01", to: "2026-03-31" };
const entry = (amount = "42.50", over: Partial<NewEntry> = {}): NewEntry => ({
  date: "2026-03-10", memo: "Paper", counterparty: "Paper Barn", documentId: null, bankLineId: null,
  lines: [{ account: "6100", amount, currency: "USD" }, { account: "1000", amount: `-${amount}`, currency: "USD" }], ...over,
});
const bank = (sourceId: string) => ({ sourceId, date: "2026-03-10", description: "PAPER BARN", amount: "-42.50", currency: "USD", reference: null });
const owner = async (name?: string) => { const shop = await makeShop(name); await vendor.connect(shop.id); return shop.as("owner"); };

describe.each(adapters)("the ledger contract: %s", (_name, make) => {
  it("posts an entry, and reads back the same amounts to the cent", async () => {
    const t = await owner(), port = make();
    const { entryId } = await port.postEntry(t, "key-00000001", entry("10.10"));
    const [e] = await port.listEntries(t, march);
    expect(e).toMatchObject({ id: entryId, date: "2026-03-10", lines: [{ account: "6100", amount: "10.10", currency: "USD" }, { account: "1000", amount: "-10.10" }] });
    expect(await port.balances(t, march)).toEqual([{ account: "1000", currency: "USD", amount: "-10.10" }, { account: "6100", currency: "USD", amount: "10.10" }]);
  });
  it("gives the same entry for the same key, and finds work by its key", async () => {
    const t = await owner(), port = make();
    const first = await port.postEntry(t, "key-00000001", entry());
    expect(await port.postEntry(t, "key-00000001", entry())).toEqual(first);
    expect(await port.listEntries(t, march)).toHaveLength(1);
    expect(await port.findByKey(t, "key-00000001")).toEqual(first);
    expect(await port.findByKey(t, "key-never-used")).toBeNull();
  });
  it("refuses an entry that doesn't balance or names an unknown account, and changes nothing", async () => {
    const t = await owner(), port = make();
    const bad = entry(); bad.lines[1]!.amount = "-42.49";
    await expect(port.postEntry(t, "key-00000001", bad)).rejects.toBeInstanceOf(PortRefused);
    const unknown = entry(); unknown.lines[0]!.account = "9999";
    await expect(port.postEntry(t, "key-00000002", unknown)).rejects.toBeInstanceOf(PortRefused);
    expect(await port.listEntries(t, march)).toEqual([]);
  });
  it("stores a bank line once, however often it arrives, and matches it once", async () => {
    const t = await owner(), port = make();
    expect(await port.importBankLines(t, [bank("b1"), bank("b1"), bank("b2")])).toEqual({ added: 2 });
    expect(await port.importBankLines(t, [bank("b1")])).toEqual({ added: 0 });
    const line = (await port.listBankLines(t, march))[0]!;
    const { entryId } = await port.postEntry(t, "key-00000001", entry("42.50", { bankLineId: line.id }));
    expect((await port.listBankLines(t, march))[0]!.entryId).toBe(entryId);
    await expect(port.postEntry(t, "key-00000002", entry("42.50", { bankLineId: line.id }))).rejects.toBeInstanceOf(PortRefused);
    expect(await port.listEntries(t, march)).toHaveLength(1);
  });
  it("matches a bank line to an entry that shows the same money, and to nothing else", async () => {
    const t = await owner(), port = make();
    await port.importBankLines(t, [bank("b1"), bank("b2")]);
    const [one, two] = await port.listBankLines(t, march);
    const right = await port.postEntry(t, "key-00000001", entry()), wrong = await port.postEntry(t, "key-00000002", entry("42.51"));
    await expect(port.matchBankLine(t, "key-match-01", { bankLineId: one!.id, entryId: wrong.entryId })).rejects.toBeInstanceOf(PortRefused);
    const match = { bankLineId: one!.id, entryId: right.entryId };
    expect(await port.matchBankLine(t, "key-match-02", match)).toEqual(match);
    expect(await port.matchBankLine(t, "key-match-02", match)).toEqual(match);
    await expect(port.matchBankLine(t, "key-match-03", { bankLineId: two!.id, entryId: right.entryId })).rejects.toBeInstanceOf(PortRefused);
    expect(await port.findByKey(t, "key-match-02")).toEqual(match);
  });
  it("opens a closed month again once for one key and keeps its entries, or says it can't at all", async () => {
    const t = await owner(), port = make(), x = { period: "2026-03", reason: "A bill came late", evidenceRef: "bill 7" };
    if (!port.reopenPeriod) return expect(port.name).toBe("simulated-vendor"); // the door refuses, and sends people to that system
    await port.postEntry(t, "key-00000001", entry());
    await expect(port.reopenPeriod(t, "key-again-0", x)).rejects.toBeInstanceOf(PortRefused);
    await port.closePeriod(t, "key-close-01", "2026-03");
    expect(await port.reopenPeriod(t, "key-again-1", x)).toEqual({ period: "2026-03" });
    expect(await port.isClosed(t, "2026-03")).toBe(false);
    expect(await port.findByKey(t, "key-again-1")).toEqual({ period: "2026-03" });
    await port.postEntry(t, "key-00000002", entry("5.00"));
    await port.closePeriod(t, "key-close-02", "2026-03");
    expect(await port.reopenPeriod(t, "key-again-1", x)).toEqual({ period: "2026-03" }); // the same request again opens nothing
    expect([await port.isClosed(t, "2026-03"), (await port.listEntries(t, march)).length]).toEqual([true, 2]);
  });
  it("closes a month once, and posts nothing into it afterwards", async () => {
    const t = await owner(), port = make();
    expect(await port.isClosed(t, "2026-03")).toBe(false);
    await port.closePeriod(t, "key-close-01", "2026-03");
    expect(await port.closePeriod(t, "key-close-01", "2026-03")).toEqual({ period: "2026-03" });
    expect(await port.isClosed(t, "2026-03")).toBe(true);
    await expect(port.closePeriod(t, "key-close-02", "2026-03")).rejects.toBeInstanceOf(PortRefused);
    await expect(port.postEntry(t, "key-00000001", entry())).rejects.toBeInstanceOf(PortRefused);
  });
  it("recognizes a file it has seen before", async () => {
    const t = await owner(), port = make();
    const file = { objectKey: `company/${t.companyId}/x`, sha256: "c".repeat(64), contentType: "image/png" };
    const first = await port.attachDocument(t, "key-00000001", file);
    expect(first.seenBefore).toBe(false);
    expect(await port.attachDocument(t, "key-00000002", file)).toEqual({ documentId: first.documentId, seenBefore: true });
  });
  it("keeps two companies apart in every operation, even with the same keys and IDs", async () => {
    const a = await owner("A"), b = await owner("B"), port = make();
    await port.importBankLines(a, [bank("same")]);
    const line = (await port.listBankLines(a, march))[0]!;
    const { documentId } = await port.attachDocument(a, "key-00000009", { objectKey: "x", sha256: "d".repeat(64), contentType: "image/png" });
    const posted = await port.postEntry(a, "key-00000001", entry());
    await port.closePeriod(a, "key-close-01", "2026-02");
    expect(await port.listEntries(b, march)).toEqual([]);
    expect(await port.listBankLines(b, march)).toEqual([]);
    expect(await port.balances(b, march)).toEqual([]);
    expect(await port.isClosed(b, "2026-02")).toBe(false);
    expect(await port.findByKey(b, "key-00000001")).toBeNull();
    await expect(port.postEntry(b, "key-00000002", entry("42.50", { bankLineId: line.id }))).rejects.toBeInstanceOf(PortRefused);
    await expect(port.postEntry(b, "key-00000003", entry("42.50", { documentId }))).rejects.toBeInstanceOf(PortRefused);
    expect((await port.postEntry(b, "key-00000001", entry())).entryId).not.toBe(posted.entryId);
  });
});
