// Moves a company's books to an outside accounting system, or back to ours. Only the owner does it, in person.
// Nothing is copied: the entries stay where they were made, and new work goes to the books chosen here.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { matches, sign } from "../core/hash.ts";
import { may } from "../core/roles.ts";
import { recheck, type Tenant } from "../core/tenant.ts";
import { VENDOR, VendorClient, type VendorSettings } from "../dsor/vendor-client.ts";
import { disconnect, saveConnection } from "./connections.ts";

const owner = async (core: Core, tenant: Tenant) => { const t = await recheck(core.db, tenant); if (t.agent || !may(t, "settings")) throw new AppError("FORBIDDEN", "Only a signed-in owner can choose where the books are kept."); return t; };
const MINUTES = 10;
const signed = (t: Tenant, until: string) => `connect-books|${t.companyId}|${t.userId}|${until}`;
/** Goes to the vendor's page and comes back with it, so nobody can finish a connection someone else started. */
export async function connectState(core: Core, tenant: Tenant): Promise<string> {
  const t = await owner(core, tenant), until = String(Date.now() + MINUTES * 60_000);
  return `${until}.${await sign(core.keys, signed(t, until))}`;
}
export async function connectBooks(core: Core, settings: VendorSettings, tenant: Tenant, x: { code: string; state: string; redirectUri: string }): Promise<void> {
  const t = await owner(core, tenant), [until = "", signature = ""] = x.state.split(".");
  if (!(await matches(core.keys, signed(t, until), signature)) || Number(until) < Date.now()) throw new AppError("INVALID_INPUT", "This connection has expired, or someone else started it. Start again.");
  await saveConnection(core, t, VENDOR, await new VendorClient(settings, core.db).exchange(x.code, x.redirectUri));
  await move(core, t, VENDOR);
}
export async function useOurBooks(core: Core, tenant: Tenant): Promise<void> {
  const t = await owner(core, tenant);
  await move(core, t, "native-neon");
  await disconnect(core, t, VENDOR);
}
async function move(core: Core, t: Tenant, adapter: string) {
  await core.db.tx(t.companyId, async (q) => {
    const [busy] = await q("SELECT count(*)::int AS n FROM proposals WHERE company_id = $1 AND state IN ('CLAIMED','PENDING_APPROVAL','APPROVED','EXECUTING','OUTCOME_UNKNOWN')", [t.companyId]);
    if (busy!.n) throw new AppError("CONFLICT", `${busy!.n} request${busy!.n === 1 ? " is" : "s are"} still open. Answer them before you move the books.`);
    await q("UPDATE companies SET ledger_adapter = $2 WHERE company_id = $1", [t.companyId, adapter]);
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'books.moved',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ to: adapter })]);
  });
}
