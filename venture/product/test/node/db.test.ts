// One connection does all of a request's transactions, and carries nothing from one to the next.
import { Client } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerRequest } from "../../src/core/approvals.ts";
import { openDb } from "../../src/core/db.ts";
import { testCore } from "../support/core.ts";
import { DATABASE_URL, expense, makeShop } from "../support/seed.ts";

let opened: Client[] = [];
beforeEach(() => { opened = []; const real = Client.prototype.connect; vi.spyOn(Client.prototype, "connect").mockImplementation(function (this: Client, ...a: never[]) { opened.push(this); return (real as Function).apply(this, a); } as never); });
afterEach(() => void vi.restoreAllMocks());
const fresh = () => openDb(DATABASE_URL);
const who = "SELECT current_user::text AS role, coalesce(current_setting('app.company_id', true), '') AS company";

describe("the database connection", () => {
  it("an approval opens one connection, not one for each transaction", async () => {
    const shop = await makeShop(), { core, use } = testCore({ db: fresh() }), owner = await shop.as("owner"), reviewer = await shop.as("reviewer");
    const { request_id: id } = (await use(owner, "post_entries", { entry: expense("900.00") })).data as { request_id: string };
    opened = [];
    expect(await answerRequest(core, reviewer, id, "approve")).toMatchObject({ status: "committed" });
    expect(opened.length).toBeLessThanOrEqual(1); // it was 17
  });
  it("carries neither the company nor the role into the next transaction, after a success or a failure", async () => {
    const db = fresh(), a = await makeShop("A"), b = await makeShop("B");
    opened = [];
    const seen = async (id: string) => (await db.tx(id, (q) => q("SELECT company_id FROM accounts"))).map((r) => r.company_id);
    expect(new Set(await seen(a.id))).toEqual(new Set([a.id]));
    expect(await db.lookup((q) => q(who))).toEqual([{ role: "app_worker", company: "" }]);
    expect(await db.lookup((q) => q("SELECT 1 FROM accounts"))).toEqual([]);
    await expect(db.tx(a.id, async (q) => { await q("UPDATE companies SET name = 'changed' WHERE company_id = $1", [a.id]); await q("SELECT nothing_like_this"); })).rejects.toThrow();
    expect(new Set(await seen(b.id))).toEqual(new Set([b.id]));
    expect(await db.tx(a.id, (q) => q("SELECT name FROM companies"))).toEqual([{ name: "A" }]); // the failed change was undone
    expect(await db.erase(a.id, (q) => q(who))).toEqual([{ role: "data_eraser", company: a.id }]);
    expect(await db.tx(b.id, (q) => q(who))).toEqual([{ role: "app_worker", company: b.id }]);
    await db.tx(a.id, (q) => q("COMMIT; BEGIN; SELECT 1")); // nobody writes this, and it still leaves nothing behind:
    expect(await db.lookup((q) => q("SELECT 1 FROM accounts"))).toEqual([]);
    expect(opened).toHaveLength(1);
  });
  it("drops a connection it can't clean, and one the server closed", async () => {
    const db = fresh(), a = await makeShop("A");
    opened = [];
    await db.tx(a.id, (q) => q("SELECT 1"));
    const first = opened[0]!, real = first.query.bind(first);
    first.query = ((text: string, ...rest: never[]) => (text === "ROLLBACK" ? Promise.reject(new Error("gone")) : (real as Function)(text, ...rest))) as never;
    await expect(db.tx(a.id, (q) => q("SELECT nothing_like_this"))).rejects.toThrow("nothing_like_this");
    expect(await db.lookup((q) => q("SELECT 1 FROM accounts"))).toEqual([]);
    expect(opened).toHaveLength(2);
    const second = opened[1]!;
    second.query = (() => Promise.reject(new Error("Connection terminated"))) as never; // closed while it waited
    expect(await db.tx(a.id, (q) => q("SELECT 1 AS ok"))).toEqual([{ ok: 1 }]);
    expect(opened).toHaveLength(3);
  });
  it("starts in one trip, and a company's ID can never be read as an order to the database", async () => {
    const db = fresh(), a = await makeShop("A"), sent = vi.spyOn(Client.prototype, "query");
    await db.tx(a.id, (q) => q("SELECT 1"));
    expect(sent).toHaveBeenCalledTimes(3); // start, the work, commit
    for (const bad of [`x', true); RESET ROLE; SELECT set_config('app.company_id', '${a.id}`, `x\\'; COMMIT; --`, "$1", '"; --']) {
      expect(await db.tx(bad, (q) => q(who))).toEqual([{ role: "app_worker", company: bad }]);
      expect(await db.tx(bad, (q) => q("SELECT 1 FROM accounts"))).toEqual([]);
    }
  });
  it("work at the same time gets its own connection, and each keeps its own company", async () => {
    const db = fresh(), shops = [await makeShop("A"), await makeShop("B"), await makeShop("C")];
    const got = await Promise.all(shops.map((s) => db.tx(s.id, (q) => q("SELECT DISTINCT company_id FROM accounts"))));
    expect(got).toEqual(shops.map((s) => [{ company_id: s.id }]));
  });
});
