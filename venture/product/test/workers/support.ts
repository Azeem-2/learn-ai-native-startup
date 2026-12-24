import { env, exports } from "cloudflare:workers";
import { createExecutionContext } from "cloudflare:test";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import worker, { type Job } from "../../src/index.ts";
import { coreFor } from "../../src/env.ts";
import type { OutEvent } from "../../src/workflows/events.ts";
import { admin, type Shop } from "../support/seed.ts";

export const BASE = "http://localhost:8787";
export const core = () => coreFor(env, exports as never);
export const calls = (name: string, args: Record<string, unknown>) => fauxAssistantMessage(fauxToolCall(name, args as never), { stopReason: "toolUse" });
export const says = (text: string) => fauxAssistantMessage(fauxText(text));
export const bankLine = (sourceId: string, description: string, amount: string, date = "2026-03-10") => ({ sourceId, date, description, amount, currency: "USD" });
/** People with their phone in their hand: signed in by `signIn`, and ready to give a code for each thing we ask one for. */
const ready = new Map<string, string>();
const context = () => Object.assign(createExecutionContext(), { exports });
export async function deliver(...jobs: Job[]) {
  const done: string[] = [];
  await worker.queue!({ queue: "jobs", messages: jobs.map((body, i) => ({ id: String(i), body, attempts: 1, timestamp: new Date(), ack: () => done.push("ack"), retry: () => done.push("retry") })) } as never, env, context() as never);
  return done;
}
/** Everything waiting in one company's outbox, sent through the real consumer. */
export async function events(companyId: string): Promise<OutEvent[]> {
  return (await admin("SELECT id, topic, body, correlation_id, created_at FROM outbox WHERE company_id = $1 ORDER BY created_at", [companyId])).map((r) => ({ id: r.id, companyId, topic: r.topic, body: r.body, correlationId: r.correlation_id ?? "", at: "" }));
}
/** Signs a made-up person in, the way the browser does, and returns the cookie. They have just given a code, unless a test says otherwise. */
export async function signIn(shop: Shop, role: keyof Shop["people"], secondStepAt: Date | null = new Date()): Promise<string> {
  const { authFor } = await import("../../src/api/http.ts");
  const { auth, pool } = authFor(env, core());
  try {
    const ctx = await auth.$context, session = await ctx.internalAdapter.createSession(shop.people[role]);
    await admin(`UPDATE auth.session SET "activeOrganizationId" = $2, "secondStepAt" = $3 WHERE id = $1`, [session.id, shop.id, secondStepAt]);
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.BETTER_AUTH_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(session.token)))));
    const cookie = `${ctx.authCookies.sessionToken.name}=${encodeURIComponent(`${session.token}.${sig}`)}`;
    if (secondStepAt && Date.now() - secondStepAt.getTime() < 60_000) ready.set(cookie, session.id);
    return cookie;
  } finally { await pool.end(); }
}
/** One request. When we ask for a code, someone who is ready gives it for exactly that action and tries once more, as our pages do. */
export const visit = async (path: string, init: RequestInit & { cookie?: string } = {}) => {
  const { cookie, ...rest } = init, headers = new Headers(rest.headers);
  if (cookie) { headers.set("cookie", cookie); if (!headers.has("origin")) headers.set("origin", BASE); }
  const go = () => exports.default.fetch(new Request(BASE + path, { redirect: "manual", ...rest, headers })), r = await go(), session = ready.get(headers.get("cookie") ?? "");
  if (!session) return r;
  const action = r.status === 403 ? ((await r.clone().json().catch(() => ({}))) as { for?: string }).for : r.status === 302 ? new URL(r.headers.get("location")!, BASE).searchParams.get("for") : null;
  if (!action) return r;
  await admin(`UPDATE auth.session SET "secondStepFor" = $2, "secondStepAt" = now() WHERE id = $1`, [session, action]);
  return go();
};
export const send = (path: string, body: unknown, over: RequestInit & { cookie?: string } = {}) => visit(path, { method: "POST", body: JSON.stringify(body), ...over });
