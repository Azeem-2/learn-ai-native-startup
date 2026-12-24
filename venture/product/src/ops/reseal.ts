// Moves what one company keeps sealed from the old signing key to the new one. The daily job runs it for every
// company, and it is safe to run again. The old key can go when `left` is 0 everywhere and its links have expired.
import type { Core } from "../core/app.ts";
import type { Query } from "../core/db.ts";
import { seal, sealedWith, unseal } from "../core/seal.ts";
import { SIGN_ON_SEAL } from "../auth/sign-on.ts";
import type { Stores } from "./erase.ts";

export async function reseal(core: Pick<Core, "db" | "keys">, signIn: Stores["signIn"], companyId: string): Promise<{ moved: number; left: number }> {
  let moved = 0;
  const move = async (rows: { id: string; sealed: string }[], about: (id: string) => readonly [string, string], save: (id: string, sealed: string) => Promise<unknown>) => {
    for (const r of rows) if (!(await sealedWith(core.keys, r.sealed))) { const [owner, use] = about(r.id); await save(r.id, await seal(core.keys, owner, use, await unseal(core.keys, owner, use, r.sealed))); moved++; }
  };
  const left = await core.db.tx(companyId, async (q) => {
    const rows = (sql: string) => q(sql, [companyId]) as Promise<{ id: string; sealed: string }[]>; // each row is held, so a token refreshed at the same moment isn't lost
    await move(await rows("SELECT kind AS id, sealed FROM connections WHERE company_id = $1 FOR UPDATE"), (kind) => [companyId, `connection:${kind}`], (id, s) => q("UPDATE connections SET sealed = $3 WHERE company_id = $1 AND kind = $2", [companyId, id, s]));
    await move(await rows("SELECT id, sealed FROM webhook_endpoints WHERE company_id = $1 AND sealed IS NOT NULL FOR UPDATE"), (id) => [companyId, `webhook:${id}`], (id, s) => q("UPDATE webhook_endpoints SET sealed = $3 WHERE company_id = $1 AND id = $2", [companyId, id, s]));
    let n = 0;
    for (const r of await rows("SELECT id, sealed FROM privacy_maps WHERE company_id = $1 AND expires_at > now()")) if (!(await sealedWith(core.keys, r.sealed))) n++; // they last a day, so they run out by themselves
    return n;
  });
  await signIn(async (q: Query) => {
    const rows = (await q(`SELECT id, "oidcConfig" AS sealed FROM auth."ssoProvider" WHERE "organizationId" = $1 AND "oidcConfig" IS NOT NULL FOR UPDATE`, [companyId])) as { id: string; sealed: string }[];
    await move(rows, () => SIGN_ON_SEAL, (id, s) => q(`UPDATE auth."ssoProvider" SET "oidcConfig" = $2 WHERE id = $1`, [id, s]));
  });
  return { moved, left };
}
