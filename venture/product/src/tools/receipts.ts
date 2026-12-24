// Receipts sent from the browser, for AI apps that can't pass a file to a tool. The link is short-lived and
// signed, names one person in one company, and that person still has to be signed in.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { matches, sign } from "../core/hash.ts";
import { may } from "../core/roles.ts";
import { acceptFile } from "../files/accept.ts";
import { recheck, type Tenant } from "../core/tenant.ts";

const MINUTES = 15;

export async function uploadLink(core: Core, tenant: Tenant): Promise<{ url: string; expires_at: string }> {
  const t = await recheck(core.db, tenant);
  if (!may(t, "attach_document")) throw new AppError("FORBIDDEN", "A viewer can't add receipts.");
  const expires = Date.now() + MINUTES * 60_000, body = `${t.companyId}.${expires}`;
  return { url: `${core.baseUrl}/upload/${body}.${await sign(core.keys, `upload:${body}:${t.userId}`)}`, expires_at: new Date(expires).toISOString() };
}
export async function checkUploadLink(core: Core, t: Tenant, link: string): Promise<void> {
  const [companyId, expires, signature, extra] = link.split(".");
  if (extra !== undefined || companyId !== t.companyId || !(await matches(core.keys, `upload:${companyId}.${expires}:${t.userId}`, signature ?? ""))) throw new AppError("NOT_FOUND", "This link isn't valid for you in this company.");
  if (Number(expires) < Date.now()) throw new AppError("EXPIRED", "This link has expired. Ask for a new one.");
}
export async function keepReceipt(core: Core, t: Tenant, body: Uint8Array): Promise<string> {
  if (!may(t, "attach_document")) throw new AppError("FORBIDDEN", "A viewer can't add receipts.");
  const { id, objectKey, contentType } = await acceptFile(core, t.companyId, body, `user:${t.userId}`);
  const kept = await core.door.command(t, "attach_document", { objectKey, sha256: id, contentType }, `upload:${id}`);
  if (kept.status !== "committed") throw new AppError("UNAVAILABLE", "message" in kept ? kept.message : "The receipt couldn't be saved.");
  return id;
}
/** Receipts with no entry yet, newest first. */
export async function waitingReceipts(core: Core, tenant: Tenant) {
  const t = await recheck(core.db, tenant);
  if (!may(t, "attach_document")) throw new AppError("FORBIDDEN", "A viewer can't see receipts.");
  const rows = await core.db.tx(t.companyId, (q) => q(`SELECT d.sha256, d.content_type, d.received_at FROM documents_received d
    WHERE d.company_id = $1 AND NOT EXISTS (SELECT 1 FROM proposals p WHERE p.company_id = $1 AND p.operation = 'post_entry' AND p.payload->>'documentId' = d.id::text AND p.state IN ('CLAIMED','PENDING_APPROVAL','EXECUTING','OUTCOME_UNKNOWN','COMMITTED'))
    ORDER BY d.received_at DESC LIMIT 20`, [t.companyId]));
  return rows.map((r) => ({ receipt_id: r.sha256 as string, type: r.content_type as string, received_at: (r.received_at as Date).toISOString() }));
}
