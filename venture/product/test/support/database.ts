// A real Postgres with pgvector (PGlite) and all our migrations, served on a port. It runs one statement
// stream at a time, so true parallel transactions still need a run against Neon.
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

export const PORT = Number(new URL(process.env.TEST_DATABASE_URL ?? "postgres://127.0.0.1:54330").port);
export default async function setup() {
  const db = await PGlite.create({ extensions: { vector } });
  for (const file of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(`migrations/${file}`, "utf8"));
  if (process.env.BREAK_RLS) // proves the isolation tests fail without the wall
    await db.exec(`DO $$ DECLARE t regclass; BEGIN FOR t IN SELECT c.oid::regclass FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relrowsecurity LOOP EXECUTE format('ALTER TABLE %s NO FORCE ROW LEVEL SECURITY', t); EXECUTE format('ALTER TABLE %s DISABLE ROW LEVEL SECURITY', t); END LOOP; END $$;`);
  await db.exec("SET search_path TO public, auth"); // in production the sign-in role's own setting does this
  const server = new PGLiteSocketServer({ db, port: PORT, host: "127.0.0.1", maxConnections: 100 });
  together(server);
  await server.start();
  return async () => { await server.stop(); await db.close(); };
}

/** One query with parameters arrives as several messages, and the server may run another connection's between
 *  them. Our two connections (the sign-in system's and the product's) then break each other, which a real
 *  Postgres never does. So the messages of one query are kept and run together. */
function together(server: PGLiteSocketServer) {
  const queue = (server as unknown as { queryQueue: { enqueue(id: number, message: Uint8Array, onData: (d: Uint8Array) => void): Promise<number> } }).queryQueue;
  const run = queue.enqueue.bind(queue), waiting = new Map<number, Uint8Array[]>(), PART = new Set([..."PBDEC"].map((c) => c.charCodeAt(0)));
  queue.enqueue = async (id, message, onData) => {
    const parts = [...(waiting.get(id) ?? []), message];
    if (PART.has(message[0]!)) { waiting.set(id, parts); return 0; }
    waiting.delete(id);
    return run(id, new Uint8Array(Buffer.concat(parts)), onData);
  };
}
