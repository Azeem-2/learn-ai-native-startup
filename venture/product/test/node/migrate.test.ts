// The migration runner, on an empty database of its own.
import { execFileSync } from "node:child_process";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { describe, expect, it } from "vitest";
import { migrate, migrationsIn } from "../../scripts/migrate.ts";

async function empty() {
  const db = await PGlite.create({ extensions: { vector } });
  const client = { query: async (sql: string, args: unknown[] = []) => (args.length ? db.query(sql, args) : { rows: (await db.exec(sql)).at(-1)?.rows ?? [] }) } as any;
  return { db, client };
}
const a = { name: "0001_a.sql", sql: "CREATE TABLE a (n int);" }, b = { name: "0002_b.sql", sql: "CREATE TABLE b (n int); INSERT INTO b VALUES (1);" };

describe("migrations", () => {
  it("runs all of ours once, on an empty database", async () => {
    const { client } = await empty(), files = migrationsIn("migrations");
    expect(await migrate(client, files, false)).toHaveLength(files.length); // only lists them
    expect(await migrate(client, files)).toEqual(files.map((f) => f.name));
    expect(await migrate(client, files)).toEqual([]);
    expect((await client.query("SELECT count(*)::int AS n FROM pg_class WHERE relname = 'proposals'")).rows[0].n).toBe(1);
  }, 60_000);
  it("undoes a file that fails, keeps the ones before it, and goes on from there", async () => {
    const { client } = await empty();
    await expect(migrate(client, [a, { name: b.name, sql: `${b.sql} SELECT nonsense;` }])).rejects.toThrow(/0002_b.sql failed/);
    expect((await client.query("SELECT to_regclass('a') IS NOT NULL AS a, to_regclass('b') IS NOT NULL AS b")).rows).toEqual([{ a: true, b: false }]);
    expect(await migrate(client, [a, b])).toEqual([b.name]);
  }, 60_000);
  it("stops when a file that ran was edited, removed or comes too early", async () => {
    const { client } = await empty();
    await migrate(client, [a, b]);
    await expect(migrate(client, [{ ...a, sql: "CREATE TABLE a (n text);" }, b])).rejects.toThrow(/changed after it ran/);
    await expect(migrate(client, [b])).rejects.toThrow(/isn't in the folder/);
    await expect(migrate(client, [{ name: "0000_x.sql", sql: "SELECT 1;" }, a, b])).rejects.toThrow(/later number/);
    expect(await migrate(client, [{ ...a, sql: a.sql + "" }, b])).toEqual([]);
  }, 60_000);
});

it("the migrations give the sign-in system every table, column and index it asks for", () => {
  expect(execFileSync(process.execPath, ["scripts/auth-schema.ts"], { encoding: "utf8" }).trim()).toBe("Nothing is missing.");
}, 60_000);
