// Each company's own connections: its bank feed, and its books when an outside system keeps them.
// A connection is found only from the verified company, and it opens only for that company.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { randomToken } from "../core/hash.ts";
import { may } from "../core/roles.ts";
import { seal, unseal } from "../core/seal.ts";
import { recheck, type Tenant } from "../core/tenant.ts";

export type ConnectionKind = "bank-feed" | "simulated-vendor";
export interface Connection { accountRef: string; secret: Record<string, string> }
type Store = Pick<Core, "db" | "keys">;

export async function saveConnection(core: Store, t: Pick<Tenant, "companyId" | "userId">, kind: ConnectionKind, c: Connection): Promise<void> {
  const sealed = await seal(core.keys, t.companyId, `connection:${kind}`, JSON.stringify(c.secret));
  await core.db.tx(t.companyId, async (q) => {
    await q("INSERT INTO connections (company_id, kind, account_ref, sealed, connected_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (company_id, kind) DO UPDATE SET account_ref = $3, sealed = $4, connected_by = $5, updated_at = now()", [t.companyId, kind, c.accountRef, sealed, t.userId]);
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'connection.saved',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ kind })]);
  });
}
export async function connectionOf(core: Store, companyId: string, kind: ConnectionKind): Promise<Connection | null> {
  const [row] = await core.db.tx(companyId, (q) => q("SELECT account_ref, sealed FROM connections WHERE company_id = $1 AND kind = $2", [companyId, kind]));
  return row ? { accountRef: row.account_ref, secret: JSON.parse(await unseal(core.keys, companyId, `connection:${kind}`, row.sealed)) } : null;
}
/** Only the owner connects, and only in person. A new bank-feed secret replaces the old one at once. */
export async function connectBankFeed(core: Core, tenant: Tenant): Promise<{ address: string; secret: string }> {
  const t = await recheck(core.db, tenant);
  if (t.agent || !may(t, "settings")) throw new AppError("FORBIDDEN", "Only a signed-in owner can connect the bank.");
  const secret = randomToken();
  await saveConnection(core, t, "bank-feed", { accountRef: "bank-feed", secret: { secret } });
  return { address: `${core.baseUrl}/webhooks/bank/${t.companyId}`, secret }; // shown once
}
export async function disconnect(core: Core, tenant: Tenant, kind: ConnectionKind): Promise<void> {
  const t = await recheck(core.db, tenant);
  if (t.agent || !may(t, "settings")) throw new AppError("FORBIDDEN", "Only a signed-in owner can do this.");
  await core.db.tx(t.companyId, async (q) => {
    await q("DELETE FROM connections WHERE company_id = $1 AND kind = $2", [t.companyId, kind]);
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'connection.removed',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ kind })]);
  });
}
