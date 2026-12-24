// The wall between companies, in every table there is, now and later.
import { describe, expect, it } from "vitest";
import { admin, db, expense, makeShop, syntheticRules } from "../support/seed.ts";
import { Door } from "../../src/dsor/door.ts";
import { nativeNeon } from "../../src/dsor/native-neon.ts";

/** Shared on purpose: approved professional rules, with no customer data in them. Adding a name here needs the founder's yes. */
const SHARED = ["knowledge_passages"];
const tables = async () => (await admin<{ name: string }>(`SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 1`)).map((t) => t.name).filter((t) => !SHARED.includes(t));

describe("the wall", () => {
  it("every table has forced row-level security, a policy and a company column", async () => {
    const bad = await admin(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND NOT (c.relrowsecurity AND c.relforcerowsecurity AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid)
        AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'company_id' AND a.attnotnull))`).then((rows) => rows.filter((r) => !SHARED.includes(r.relname)));
    expect(bad).toEqual([]);
    expect((await tables()).length).toBeGreaterThan(15);
  });
  it("the one shared table holds rules only, and no company can write to it", async () => {
    const columns = await admin<{ name: string }>("SELECT column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'knowledge_passages' ORDER BY 1");
    expect(columns.map((c) => c.name)).toEqual(["body", "document", "embedding", "model", "part", "title", "version"]);
    const shop = await makeShop();
    for (const sql of ["INSERT INTO knowledge_passages (document, version, part, title, body, model, embedding) VALUES ('x', repeat('0',64), 0, 't', 'b', 'm', array_fill(0, ARRAY[1024])::vector)", "UPDATE knowledge_passages SET body = 'x'", "DELETE FROM knowledge_passages"])
      await expect(db.tx(shop.id, (q) => q(sql))).rejects.toThrow("permission denied");
  });
  it("the app's role owns nothing, can't bypass the wall and can't read the sign-in tables", async () => {
    const [role] = await admin("SELECT rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname = 'app_worker'");
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreaterole: false });
    expect(await admin("SELECT relname FROM pg_class WHERE relowner = 'app_worker'::regrole")).toEqual([]);
    const shop = await makeShop();
    await expect(db.tx(shop.id, (q) => q(`SELECT * FROM auth."user"`))).rejects.toThrow("permission denied");
  });
  it("one company sees no row of another in any table, and can't write into it", async () => {
    const a = await makeShop("A"), b = await makeShop("B");
    await new Door({ db, rules: syntheticRules, adapters: { "native-neon": nativeNeon } }).command(await a.as("owner"), "post_entry", expense("5.00"), "job-0001");
    expect(await admin("SELECT count(*)::int AS n FROM entries WHERE company_id = $1", [a.id])).toEqual([{ n: 1 }]); // there is something to see
    for (const table of await tables()) {
      const [seen] = await db.tx(b.id, (q) => q(`SELECT count(*)::int AS n FROM ${table} WHERE company_id <> $1`, [b.id]));
      expect([table, seen!.n]).toEqual([table, 0]);
    }
    expect(await db.tx(b.id, (q) => q("SELECT * FROM memberships WHERE company_id = $1", [a.id]))).toEqual([]);
    await expect(db.tx(b.id, (q) => q("INSERT INTO accounts (company_id, code, name, kind) VALUES ($1,'7777','x','asset')", [a.id]))).rejects.toThrow("row-level security");
  });
  it("with no company set, every table looks empty", async () => {
    await makeShop();
    for (const table of await tables()) expect([table, (await db.lookup((q) => q(`SELECT count(*)::int AS n FROM ${table}`)))[0]!.n]).toEqual([table, 0]);
  });
  it("a company never carries over into the next transaction", async () => {
    const a = await makeShop();
    await db.tx(a.id, (q) => q("SELECT 1"));
    expect((await db.lookup((q) => q("SELECT current_company() AS c")))[0]!.c).toBeNull();
  });
});
