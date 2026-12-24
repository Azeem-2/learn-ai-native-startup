// API keys for a company's own programs. We keep only a hash, a key has one role, and it can never approve.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { randomToken, sha256 } from "../core/hash.ts";
import { may } from "../core/roles.ts";
import { asAgent, resolveTenant, type Role, type Tenant } from "../core/tenant.ts";

export async function createApiKey(core: Core, t: Tenant, x: { name: string; role: "viewer" | "reviewer"; days: number }): Promise<{ id: string; key: string }> {
  if (t.agent || !may(t, "api_keys")) throw new AppError("FORBIDDEN", "Only a signed-in owner can make an API key.");
  if (!x.name.trim() || x.days < 1 || x.days > 365) throw new AppError("INVALID_INPUT", "Give the key a name, and a life of 1 to 365 days.");
  const key = `ldk_${randomToken()}`;
  const id = await core.db.tx(t.companyId, async (q) => {
    const [row] = await q("INSERT INTO api_keys (company_id, key_hash, hint, name, role, created_by, expires_at) VALUES ($1,$2,$3,$4,$5,$6, now() + make_interval(days => $7)) RETURNING id", [t.companyId, await sha256(key), key.slice(0, 8), x.name.trim().slice(0, 80), x.role, t.userId, x.days]);
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'api_key.created',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ id: row!.id, role: x.role })]);
    return row!.id as string;
  });
  return { id, key }; // shown once
}
export async function revokeApiKey(core: Core, t: Tenant, id: string) {
  if (t.agent || !may(t, "api_keys")) throw new AppError("FORBIDDEN", "Only a signed-in owner can do this.");
  await core.db.tx(t.companyId, async (q) => {
    if (!(await q("UPDATE api_keys SET revoked_at = now() WHERE company_id = $1 AND id = $2 AND revoked_at IS NULL RETURNING id", [t.companyId, id])).length) throw new AppError("NOT_FOUND", "There is no such key.");
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'api_key.revoked',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ id })]);
  });
  await core.door.withdraw(t, `agent:api-key-${id}`, "The API key that asked for this was revoked. Nothing was changed.");
}
/** The key acts for the owner who made it, with the key's own role if that is lower. It stops when that person leaves. */
export async function tenantFromApiKey(core: Core, key: string): Promise<Tenant> {
  const [row] = await core.db.lookup(async (q) => q<{ company_id: string; key_id: string; role: Role; created_by: string }>("SELECT * FROM find_api_key($1)", [await sha256(key)]));
  if (!row) throw new AppError("UNAUTHENTICATED", "This API key isn't valid.");
  const owner = await resolveTenant(core.db, { userId: row.created_by, companyId: row.company_id, door: "api" });
  if (owner.role !== "owner") throw new AppError("UNAUTHENTICATED", "The person who made this key is no longer an owner.");
  await core.db.tx(row.company_id, (q) => q("UPDATE api_keys SET last_used_at = now() WHERE company_id = $1 AND id = $2", [row.company_id, row.key_id]));
  return { ...asAgent(owner, `api-key-${row.key_id}`), role: row.role };
}
