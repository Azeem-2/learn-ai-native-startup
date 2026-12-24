// Made-up companies, people and rules. Nothing here is real.
import { Client } from "pg";
import { openDb } from "../../src/core/db.ts";
import { resolveTenant, type Door, type Role, type Tenant } from "../../src/core/tenant.ts";
import { RuleSet, Rules } from "../../src/ksor/rules.ts";
import type { Account } from "../../src/dsor/port.ts";
import rulesFixture from "../fixtures/synthetic-rules.json" with { type: "json" };

export const DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:54330/postgres"; // the load test points it at staging
export const db = openDb(DATABASE_URL);
export const syntheticRules = new Rules(RuleSet.parse(rulesFixture));
export const noRules = new Rules({ synthetic: true, built_from: "none", documents: [] });

export async function admin<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = new Client({ connectionString: process.env.TEST_ADMIN_URL ?? DATABASE_URL }); // on Neon the product logs in with fewer rights than the one who fills the tables
  c.on("error", () => undefined);
  await c.connect();
  // In a transaction, because the test database shares one session between connections.
  try { await c.query("BEGIN"); const { rows } = await c.query(sql, params); await c.query("COMMIT"); return rows as T[]; } finally { await c.end(); }
}
export const CHART: Account[] = [
  { code: "1000", name: "Bank", kind: "asset", ownerOnly: false }, { code: "1200", name: "Receivables", kind: "asset", ownerOnly: false },
  { code: "2000", name: "Payables", kind: "liability", ownerOnly: false }, { code: "4000", name: "Sales", kind: "income", ownerOnly: false },
  { code: "6100", name: "Supplies", kind: "expense", ownerOnly: false }, { code: "6200", name: "Software", kind: "expense", ownerOnly: false },
  { code: "6300", name: "Rent", kind: "expense", ownerOnly: false }, { code: "6900", name: "Payroll", kind: "expense", ownerOnly: true },
];
export interface Shop { id: string; people: Record<Role, string>; as(role: Role, agent?: string, door?: Door): Promise<Tenant> }

export async function makeShop(name = "Shop", adapter = "native-neon", setUp?: (id: string) => Promise<void>): Promise<Shop> {
  const id = `co_${crypto.randomUUID().slice(0, 12)}`;
  await admin(`INSERT INTO auth.organization (id, name, slug, "createdAt") VALUES ($1, $2, $1, now())`, [id, name]);
  const people = {} as Record<Role, string>;
  for (const role of ["owner", "reviewer", "viewer"] as const) {
    people[role] = `${role}_${id}`;
    await admin(`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, $1, $2, true, now(), now())`, [people[role], `${people[role]}@example.test`]);
    await admin(`INSERT INTO auth.member (id, "organizationId", "userId", role, "createdAt") VALUES (gen_random_uuid()::text, $1, $2, $3, now())`, [id, people[role], role]);
  }
  await (setUp ? setUp(id) : db.tx(id, async (q) => {
    await q("INSERT INTO companies (company_id, name, currency, ledger_adapter) VALUES ($1,$2,'USD',$3)", [id, name, adapter]);
    for (const a of CHART) await q("INSERT INTO accounts (company_id, code, name, kind, owner_only) VALUES ($1,$2,$3,$4,$5)", [id, a.code, a.name, a.kind, a.ownerOnly]);
  }));
  return { id, people, as: (role, agent, door = "api") => resolveTenant(db, { userId: people[role], companyId: id, door, agent: agent ?? null }) };
}
export const expense = (amount: string, over: Record<string, unknown> = {}) => ({
  date: "2026-03-10", memo: "Test expense", counterparty: "Paper Barn", lines: [{ account: "6100", amount, currency: "USD" }, { account: "1000", amount: `-${amount}`, currency: "USD" }], ...over,
});
