// What is waiting for a reviewer, as this person may see it.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { recheck, type Tenant } from "../core/tenant.ts";

export async function waitingRequests(core: Core, tenant: Tenant, period?: string) {
  const t = await recheck(core.db, tenant);
  if (!may(t, "list_transactions")) throw new AppError("FORBIDDEN", "You can't see requests.");
  const secret = may(t, "owner_only_accounts") ? [] : (await core.door.read(t, "list_accounts", (p, x) => p.listAccounts(x))).data.filter((a) => a.ownerOnly).map((a) => a.code);
  const rows = await core.db.tx(t.companyId, (q) => q(`SELECT id, operation, payload, principal, on_behalf_of, result->'reasons' AS reasons, result->'rules' AS rules, created_at, expires_at FROM proposals
    WHERE company_id = $1 AND state = 'PENDING_APPROVAL' AND expires_at > now() AND ($2::text IS NULL OR payload->>'period' = $2 OR left(payload->>'date', 7) = $2
      OR (operation = 'match_bank_line' AND EXISTS (SELECT 1 FROM bank_lines b WHERE b.company_id = proposals.company_id AND b.id::text = payload->>'bankLineId' AND to_char(b.line_date, 'YYYY-MM') = $2))) ORDER BY created_at, id LIMIT 200`, [t.companyId, period ?? null]));
  return rows.filter((r) => !(r.payload.lines ?? []).some((l: { account: string }) => secret.includes(l.account)))
    .map((r) => ({ request_id: r.id as string, operation: r.operation as string, details: r.payload as Record<string, any>, reasons: (r.reasons ?? []) as string[], rules: (r.rules ?? []) as { document: string; version: string }[], expires_at: (r.expires_at as Date).toISOString(), yours: r.on_behalf_of === t.userId || r.principal === `user:${t.userId}` }));
}
