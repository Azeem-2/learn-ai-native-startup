// npm run migrate. Runs each new file in migrations/ once, in order, each in its own transaction, and keeps a
// record of it. If a file that already ran was edited, it stops. Run it as the role that owns the tables.
//   DATABASE_URL=... npm run migrate            runs what is new
//   DATABASE_URL=... npm run migrate -- --list  only says what is new
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { Client } from "pg";

export interface Migration { name: string; sql: string }
const fingerprint = (sql: string) => createHash("sha256").update(sql.replaceAll("\r\n", "\n")).digest("hex");
export const migrationsIn = (folder: string): Migration[] => readdirSync(folder).filter((f) => f.endsWith(".sql")).sort().map((name) => ({ name, sql: readFileSync(`${folder}/${name}`, "utf8") }));

export async function migrate(client: Pick<Client, "query">, files: Migration[], run = true): Promise<string[]> {
  const one = async (sql: string, args: unknown[] = []) => (await client.query(sql, args)).rows;
  await one("SELECT pg_advisory_lock(727274)"); // two people running it at once take turns
  try {
    await one("CREATE SCHEMA IF NOT EXISTS ops");
    await one("CREATE TABLE IF NOT EXISTS ops.migrations (name text PRIMARY KEY, sha256 text NOT NULL, ran_at timestamptz NOT NULL DEFAULT now())");
    const before = new Map((await one("SELECT name, sha256 FROM ops.migrations")).map((r) => [r.name as string, r.sha256 as string]));
    for (const [name, hash] of before) {
      const file = files.find((f) => f.name === name);
      if (!file) throw new Error(`${name} ran here before, and it isn't in the folder. Nothing was done.`);
      if (fingerprint(file.sql) !== hash) throw new Error(`${name} was changed after it ran. Put it back, and write a new file. Nothing was done.`);
    }
    const last = [...before.keys()].sort().at(-1) ?? "", fresh = files.filter((f) => !before.has(f.name));
    const skipped = fresh.find((f) => f.name < last);
    if (skipped) throw new Error(`${skipped.name} comes before ${last}, which already ran. Give it a later number. Nothing was done.`);
    if (run) for (const f of fresh) {
      await one("BEGIN");
      try { await client.query(f.sql); await one("INSERT INTO ops.migrations (name, sha256) VALUES ($1,$2)", [f.name, fingerprint(f.sql)]); await one("COMMIT"); } catch (error) { await one("ROLLBACK"); throw new Error(`${f.name} failed, and all of it was undone: ${(error as Error).message}`); }
    }
    return fresh.map((f) => f.name);
  } finally { await one("SELECT pg_advisory_unlock(727274)"); }
}
if (process.argv[1]?.endsWith("migrate.ts")) {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in this terminal first.");
  const client = new Client({ connectionString: process.env.DATABASE_URL }), list = process.argv.includes("--list");
  await client.connect();
  try { const names = await migrate(client, migrationsIn("migrations"), !list); console.log(names.length ? `${list ? "New" : "Ran"}: ${names.join(", ")}` : "Nothing new."); } finally { await client.end(); }
}
