// npm run logins. Makes (or gives new passwords to) the two restricted logins the Worker uses, and writes their addresses
// to a file that git ignores. Nothing is printed. Run it as the role that owns the tables, after `npm run migrate`.
//   DATABASE_URL=... npm run logins -- STAGING
// `ledger_app` can do nothing until it becomes app_worker or data_eraser. `ledger_auth` sees only the sign-in tables.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Client } from "pg";

const { DATABASE_URL } = process.env, label = process.argv[2] ?? "", file = ".env.neon";
if (!DATABASE_URL || !/^[A-Z]+$/.test(label)) throw new Error("Set DATABASE_URL, and say which database this is, such as STAGING.");
const client = new Client({ connectionString: DATABASE_URL }), made: Record<string, string> = {};
await client.connect();
try {
  await client.query("BEGIN");
  for (const role of ["ledger_app", "ledger_auth"]) {
    const password = randomBytes(24).toString("hex"), there = (await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role])).rowCount;
    await client.query(`${there ? "ALTER" : "CREATE"} ROLE ${role} LOGIN NOBYPASSRLS PASSWORD '${password}'`); // hex, so it can't end the quote
    const url = new URL(DATABASE_URL); url.username = role; url.password = password; made[role] = url.toString();
  }
  await client.query("GRANT app_worker, data_eraser TO ledger_app WITH INHERIT FALSE, SET TRUE");
  await client.query("GRANT USAGE ON SCHEMA auth TO ledger_auth");
  await client.query("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO ledger_auth");
  await client.query("ALTER DEFAULT PRIVILEGES IN SCHEMA auth GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ledger_auth");
  await client.query("ALTER ROLE ledger_auth SET search_path = auth");
  const unsafe = (await client.query("SELECT rolname FROM pg_roles WHERE rolname IN ('ledger_app','ledger_auth') AND (rolsuper OR rolbypassrls OR rolcreaterole)")).rows;
  if (unsafe.length) throw new Error("A login could get around the walls. Nothing was changed.");
  await client.query("COMMIT");
} catch (error) { await client.query("ROLLBACK"); throw error; } finally { await client.end(); }
const keep = (existsSync(file) ? readFileSync(file, "utf8") : "").split("\n").filter((l) => l && !l.startsWith(`${label}_APP_URL=`) && !l.startsWith(`${label}_AUTH_URL=`));
writeFileSync(file, [...keep, `${label}_APP_URL=${made.ledger_app}`, `${label}_AUTH_URL=${made.ledger_auth}`, ""].join("\n"));
console.log(`Two logins are ready. Their addresses are in ${file}, which git ignores.`);
