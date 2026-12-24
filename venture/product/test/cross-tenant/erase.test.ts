// Deleting a company or a conversation: everything goes, only that company's goes, and the proof is honest.
import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { DELETED, eraseCompany, eraseConversation, KEPT, type Stores } from "../../src/ops/erase.ts";
import { confirmAccessReview, auditLog, deleteExpired, makeAccessReview, RETENTION } from "../../src/ops/keep.ts";
import { testCore } from "../support/core.ts";
import { admin, DATABASE_URL, db, makeShop, type Shop } from "../support/seed.ts";
import { countsOf, fillEverything, tables } from "./fill.ts";

function stores(stuck = false) {
  const talks = new Map<string, number>(), did: string[] = [], key = (...x: string[]) => x.join("/");
  const s: Stores = {
    stopWork: async (co) => void did.push(`stop ${co}`), forget: async (co) => void did.push(`forget ${co}`), eraseDraft: async () => undefined, endRuns: async (_co, periods) => periods.length,
    eraseConversation: async (co, u, ch) => { if (!stuck) talks.delete(key(co, u, ch)); }, conversationIsEmpty: async (co, u, ch) => !talks.has(key(co, u, ch)),
    signIn: async (work) => {
      const client = new Client({ connectionString: DATABASE_URL });
      await client.connect();
      try { await client.query("BEGIN"); const r = await work(async (text, params) => (await client.query(text, params)).rows); await client.query("COMMIT"); return r; } catch (e) { await client.query("ROLLBACK"); throw e; } finally { await client.end(); }
    },
  };
  return { s, talks, did, chat: (shop: Shop) => talks.set(key(shop.id, shop.people.owner, "whatsapp"), 3) };
}

describe("deleting a company", () => {
  it("names every table as deleted or kept, so a new one can't be forgotten", async () => {
    expect([...DELETED, ...Object.keys(KEPT)].sort()).toEqual(await tables());
  });
  it("leaves no word of it in any store, says what it kept and couldn't reach, and touches nobody else", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), c = testCore(), x = stores(), m = await fillEverything(a), other = await fillEverything(b), before = await countsOf(b.id);
    for (const shop of [a, b]) { x.chat(shop); await c.files.put(`company/${shop.id}/receipts/1`, new Uint8Array([1]), "image/png"); }
    const r = await eraseCompany(c.core, x.s, a.id, "operator:test", "the customer asked");
    expect(r.verified).toBe(true);
    expect(r.lines.filter((l) => l.left > 0).map((l) => l.store).sort()).toEqual(["billable_results", "case_records", "matters"]);
    expect(r.not_erased.length).toBeGreaterThan(3);
    const after = await countsOf(a.id);
    for (const t of DELETED) expect([t, after[t]]).toEqual([t, 0]);
    for (const t of await tables()) expect([t, JSON.stringify(await admin(`SELECT * FROM ${t}`)).includes(m.mark)]).toEqual([t, false]);
    expect(await admin(`SELECT 1 FROM auth."user" WHERE id LIKE $1 UNION ALL SELECT 1 FROM auth.organization WHERE id = $2`, [`%${a.id}`, a.id])).toEqual([]);
    expect([await c.files.list(`company/${a.id}/`), x.did]).toEqual([[], [`stop ${a.id}`, `forget ${a.id}`]]);
    expect(await countsOf(b.id)).toEqual(before);
    expect(JSON.stringify(await admin("SELECT body FROM case_texts WHERE company_id = $1", [b.id]))).toContain(other.mark);
    expect([await c.files.list(`company/${b.id}/`), x.talks.size]).toEqual([[`company/${b.id}/receipts/1`], 1]);
    expect(await admin("SELECT kind FROM case_records WHERE company_id = $1 ORDER BY seq", [a.id])).toEqual([{ kind: "claim" }, { kind: "erasure" }]);
  });
  it("can run again after it stopped halfway, and a person with another company keeps their account", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), c = testCore(), x = stores();
    await fillEverything(a);
    await admin(`INSERT INTO auth.member (id, "organizationId", "userId", role, "createdAt") VALUES (gen_random_uuid()::text, $1, $2, 'viewer', now())`, [b.id, a.people.viewer]);
    const died = { ...x.s, signIn: async () => { throw new Error("the server died"); } } as Stores;
    await expect(eraseCompany(c.core, died, a.id, "operator:test", "asked")).rejects.toThrow("died");
    expect((await eraseCompany(c.core, x.s, a.id, "operator:test", "asked")).verified).toBe(true);
    expect(await admin(`SELECT id FROM auth."user" WHERE id LIKE $1`, [`%${a.id}`])).toEqual([{ id: a.people.viewer }]);
  });
  it("never claims more than it checked", async () => {
    const a = await makeShop(), x = stores(true);
    x.chat(a);
    expect((await eraseCompany(testCore().core, x.s, a.id, "operator:test", "asked")).verified).toBe(false);
  });
});
describe("deleting one conversation", () => {
  it("takes the chat and what was learned from it, and leaves the books", async () => {
    const a = await makeShop(), x = stores(), c = testCore();
    await fillEverything(a); x.chat(a);
    const before = await countsOf(a.id), r = await eraseConversation(c.core, x.s, a.id, a.people.owner, "whatsapp", "operator:test", "the person asked"), after = await countsOf(a.id);
    expect([r.verified, x.talks.size]).toEqual([true, 0]);
    expect(Object.keys(before).filter((t) => before[t] !== after[t]).sort()).toEqual(["erasures", "experience", "privacy_maps"]);
  });
});

describe("keeping records in order", () => {
  it("deletes each kind after its time, and nothing sooner", async () => {
    const a = await makeShop(), old = await makeShop();
    await fillEverything(a); await fillEverything(old);
    const column: Record<string, string> = { privacy_maps: "expires_at", phone_codes: "expires_at", approval_links: "expires_at", inbox: "received_at", webhook_deliveries: "created_at", outbox: "sent_at", experience: "at", audit_log: "at", app_reads: "day" };
    expect(Object.keys(column).sort()).toEqual(Object.keys(RETENTION).sort());
    for (const [t, r] of Object.entries(RETENTION)) {
      await admin(`UPDATE ${t} SET ${column[t]} = now() - make_interval(days => $2, hours => ${t === "app_reads" ? 24 : 1}) WHERE company_id = $1`, [old.id, r.days]);
      await admin(`UPDATE ${t} SET ${column[t]} = now() - make_interval(days => $2) + interval '${t === "app_reads" ? 0 : 1} hour' WHERE company_id = $1`, [a.id, r.days]);
    }
    expect(await deleteExpired(db, old.id)).toEqual(Object.fromEntries(Object.keys(RETENTION).map((t) => [t, 1])));
    expect(await deleteExpired(db, a.id)).toEqual({});
  });
  it("sends the owner the list of people once a month, and only an owner confirms it", async () => {
    const a = await makeShop(), { core } = testCore(), owner = await a.as("owner");
    expect((await makeAccessReview(core, a.id, "2026-04")).map((p) => p.user_id)).toEqual([a.people.owner]);
    expect(await makeAccessReview(core, a.id, "2026-04")).toEqual([]);
    await expect(confirmAccessReview(core, await a.as("reviewer"), "2026-04")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await confirmAccessReview(core, owner, "2026-04");
    await expect(confirmAccessReview(core, owner, "2026-04")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await auditLog(core, owner)).map((l) => l.action)).toContain("access_review.confirmed");
    await expect(auditLog(core, await a.as("owner", "bookkeeper"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(db.tx(a.id, (q) => q("DELETE FROM audit_log"))).rejects.toThrow("permission denied");
  });
});
