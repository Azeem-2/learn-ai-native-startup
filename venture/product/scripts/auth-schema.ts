// Says what Better Auth's tables still need, after all our migrations. Run it when src/auth/auth.ts changes, and put
// what it prints into a new migration, with auth. in front of each table. A test runs the same comparison.
//   node scripts/auth-schema.ts
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { getMigrations } from "better-auth/db/migration";
import { Pool } from "pg";
import { createAuth } from "../src/auth/auth.ts";

export async function missing(pool: Pool): Promise<string> {
  const nothing = async () => undefined;
  const auth = createAuth({ database: pool, secret: "only-for-comparing-the-schema-0000", keys: ["only-for-comparing-the-schema"], baseURL: "http://localhost:8787", sendEmail: nothing, onCompanyCreated: nothing, audit: nothing, mayConnect: nothing, mayTryCode: async () => true, useCode: async () => true, spend: async () => true });
  return (await (await getMigrations(auth.options)).compileMigrations()).replace(/^;$/, "").trim();
}
if (process.argv[1]?.endsWith("auth-schema.ts")) {
  const db = await PGlite.create({ extensions: { vector } }), folder = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(folder).filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(new URL(f, folder), "utf8"));
  await db.exec("SET search_path TO auth");
  const server = new PGLiteSocketServer({ db, port: 54401, host: "127.0.0.1", maxConnections: 10 });
  await server.start();
  const pool = new Pool({ connectionString: "postgres://postgres:postgres@127.0.0.1:54401/postgres", max: 1 });
  console.log((await missing(pool)) || "Nothing is missing.");
  await pool.end(); await server.stop(); await db.close();
}
