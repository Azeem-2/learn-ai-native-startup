// A real Postgres for tests (PGlite), served on a local port so the Worker reaches it the way it reaches Neon.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import type { TestProject } from "vitest/node";

export const TEST_PORT = 54329;

export default async function setup(_project: TestProject) {
  const db = await PGlite.create();
  await db.exec(readFileSync("migrations/0001_notes.sql", "utf8"));
  // Break the wall on purpose, to see the tests fail: BREAK_RLS=1 npx vitest run
  if (process.env.BREAK_RLS) await db.exec("ALTER TABLE notes NO FORCE ROW LEVEL SECURITY; ALTER TABLE notes DISABLE ROW LEVEL SECURITY;");
  const server = new PGLiteSocketServer({ db, port: TEST_PORT, host: "127.0.0.1", maxConnections: 10 });
  await server.start();
  return async () => { await server.stop(); await db.close(); };
}
