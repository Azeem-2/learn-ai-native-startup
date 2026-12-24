// Events sent to a customer's own system, signed in the Standard Webhooks format. A delivery that fails is sent
// again with the same ID, so the receiver can tell a copy from a new event.
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { may } from "../core/roles.ts";
import { seal, unseal } from "../core/seal.ts";
import { recheck, type Tenant } from "../core/tenant.ts";
import type { OutEvent } from "../workflows/events.ts";

/** What a customer may subscribe to, and the event of ours behind it. See docs/platform-policy.md. */
export const WEBHOOK_EVENTS = {
  "close.ready": { topic: "close.ready_to_approve", description: "Every bank line of a month has an entry, and a reviewer can sign the month off.", data: (b: Record<string, any>) => ({ period: b.period, request_id: b.request_id }) },
  "close.waiting": { topic: "close.waiting_for_you", description: "A close needs people: questions to answer or requests to approve.", data: (b: Record<string, any>) => ({ period: b.period, questions: b.questions, requests: b.requests }) },
  "close.closed": { topic: "close.report_ready", description: "A month was signed off, and its report is ready.", data: (b: Record<string, any>) => ({ period: b.period }) },
} as const;
export type WebhookJob = { kind: "webhook"; companyId: string; endpointId: string; event: { id: string; type: string; at: string; data: Record<string, unknown> } };

const sealFor = (id: string) => `webhook:${id}`;
const newSecret = () => `whsec_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))}`;
export async function signWebhook(secret: string, id: string, at: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(atob(secret.slice(6)), (c) => c.charCodeAt(0)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `v1,${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${at}.${body}`)))))}`;
}
/** Only a public https address with a name. No numbers, no inside names, no port and no password in it. */
export function publicHttpsUrl(raw: string, ours: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new AppError("INVALID_INPUT", "Give a full https address."); }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.port || u.username || u.password || !host.includes(".") || /^[\d.]+$/.test(host) || host.includes(":") || /\.(local|internal|localhost|arpa)$/.test(host) || host === new URL(ours).hostname) throw new AppError("INVALID_INPUT", "Give a public https address on your own domain.");
  return u;
}
const ownerOnly = async (core: Core, tenant: Tenant) => { const t = await recheck(core.db, tenant); if (t.agent || !may(t, "webhooks")) throw new AppError("FORBIDDEN", "Only a signed-in owner can do this."); return t; };

export async function addWebhook(core: Core, tenant: Tenant, x: { url: string; events: string[] }): Promise<{ id: string; secret: string }> {
  const t = await ownerOnly(core, tenant), url = publicHttpsUrl(x.url, core.baseUrl).href, id = crypto.randomUUID(), secret = newSecret(), sealed = await seal(core.keys, t.companyId, sealFor(id), secret);
  if (!x.events.length || x.events.some((e) => !Object.hasOwn(WEBHOOK_EVENTS, e))) throw new AppError("INVALID_INPUT", `Choose from ${Object.keys(WEBHOOK_EVENTS).join(", ")}.`);
  await core.db.tx(t.companyId, async (q) => {
    const [{ n } = { n: 0 }] = await q("SELECT count(*)::int AS n FROM webhook_endpoints WHERE company_id = $1 AND disabled_at IS NULL", [t.companyId]);
    if (n >= 5) throw new AppError("INVALID_INPUT", "A company can have five webhooks. Remove one first.");
    await q("INSERT INTO webhook_endpoints (company_id, id, url, events, created_by, sealed) VALUES ($1,$2,$3,$4,$5,$6)", [t.companyId, id, url, [...new Set(x.events)], t.userId, sealed]);
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'webhook.added',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ id, host: new URL(url).hostname, events: x.events })]);
  });
  return { id, secret };
}
export async function removeWebhook(core: Core, tenant: Tenant, id: string): Promise<void> {
  const t = await ownerOnly(core, tenant);
  await core.db.tx(t.companyId, async (q) => {
    if (!/^[0-9a-f-]{36}$/.test(id) || !(await q("UPDATE webhook_endpoints SET disabled_at = now() WHERE company_id = $1 AND id = $2 AND disabled_at IS NULL RETURNING id", [t.companyId, id])).length) throw new AppError("NOT_FOUND", "There is no such webhook.");
    await q("INSERT INTO audit_log (company_id, actor, action, detail) VALUES ($1,$2,'webhook.removed',$3)", [t.companyId, `user:${t.userId}`, JSON.stringify({ id })]);
  });
}
export const listWebhooks = (core: Core, t: Tenant) => core.db.tx(t.companyId, (q) => q<{ id: string; url: string; events: string[] }>("SELECT id, url, events FROM webhook_endpoints WHERE company_id = $1 AND disabled_at IS NULL ORDER BY created_at", [t.companyId]));

/** One job for each address that asked for this event. */
export async function webhookJobs(core: Core, e: OutEvent): Promise<WebhookJob[]> {
  const found = Object.entries(WEBHOOK_EVENTS).find(([, x]) => x.topic === e.topic);
  if (!found) return [];
  const rows = await core.db.tx(e.companyId, (q) => q("SELECT id FROM webhook_endpoints WHERE company_id = $1 AND disabled_at IS NULL AND $2 = ANY(events)", [e.companyId, found[0]]));
  return rows.map((r) => ({ kind: "webhook", companyId: e.companyId, endpointId: r.id, event: { id: e.id, type: found[0], at: e.at || new Date().toISOString(), data: found[1].data(e.body) } }));
}
/** Sends one delivery. It throws when the receiver didn't take it, so the queue tries again later. */
export async function sendWebhook(core: Core, job: WebhookJob, send: typeof fetch = fetch): Promise<"sent" | "already sent" | "gone"> {
  const { companyId, endpointId, event } = job;
  const [row] = await core.db.tx(companyId, async (q) => {
    await q("INSERT INTO webhook_deliveries (company_id, endpoint_id, event_id, topic) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [companyId, endpointId, event.id, event.type]);
    return q("UPDATE webhook_deliveries d SET attempts = attempts + 1 FROM webhook_endpoints w WHERE d.company_id = $1 AND d.endpoint_id = $2 AND d.event_id = $3 AND w.company_id = d.company_id AND w.id = d.endpoint_id RETURNING w.url, w.disabled_at, w.sealed, d.delivered_at", [companyId, endpointId, event.id]);
  });
  if (!row || row.disabled_at || !row.sealed) return "gone";
  if (row.delivered_at) return "already sent";
  const body = JSON.stringify({ type: event.type, timestamp: event.at, data: event.data }), at = Math.floor(Date.now() / 1000);
  const r = await send(row.url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json", "webhook-id": event.id, "webhook-timestamp": String(at), "webhook-signature": await signWebhook(await unseal(core.keys, companyId, sealFor(endpointId), row.sealed), event.id, at, body) }, body }).then((x) => x.status, () => 0);
  await core.db.tx(companyId, async (q) => {
    await q("UPDATE webhook_deliveries SET last_status = $4, delivered_at = CASE WHEN $4 BETWEEN 200 AND 299 THEN now() END WHERE company_id = $1 AND endpoint_id = $2 AND event_id = $3", [companyId, endpointId, event.id, r]);
    if (r === 410) await q("UPDATE webhook_endpoints SET disabled_at = now() WHERE company_id = $1 AND id = $2", [companyId, endpointId]); // the receiver said never again
  });
  if (r === 410) return "gone";
  if (r < 200 || r > 299) throw new Error(`The webhook got ${r || "no answer"}.`);
  return "sent";
}
