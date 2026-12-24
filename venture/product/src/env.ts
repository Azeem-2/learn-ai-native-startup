// Connects the product core to Cloudflare: the database, files, the Workflow and the stop switch.
import { safeError } from "./core/log.ts";
import { createModels, type Models } from "@earendil-works/pi-ai/models";
import { createAI } from "agents/models/pi-ai";
import { stripe, type Payments } from "./billing/payments.ts";
import { openDb } from "./core/db.ts";
import { createCore, type Core, type Files } from "./core/app.ts";
import { AppError } from "./core/errors.ts";
import { keyRing } from "./core/hash.ts";
import type { Tenant } from "./core/tenant.ts";
import { webScanner, type Scan } from "./files/accept.ts";
import { nativeNeon } from "./dsor/native-neon.ts";
import type { LedgerPort } from "./dsor/port.ts";
import type { Db } from "./core/db.ts";
import { RuleSet, Rules } from "./ksor/rules.ts";
import admitted from "./ksor/rules.generated.json" with { type: "json" };
import { both, detectFormats, filterService, type Detect } from "./privacy/detect.ts";
import { ACTIONS } from "./privacy/privacy.ts";
import { searchRules, workersAiEmbed, type Embed } from "./search/search.ts";
import { ingestId } from "./workflows/ids.ts";
import { closeId, type CloseParams } from "./workflows/monthly-close.ts";
import { WORKER } from "./worker/conversation.ts";
import { draftName } from "./worker/review-draft.ts";

export type Exports = Cloudflare.Exports;
export const adapters: Record<string, (db: Db) => LedgerPort> = { "native-neon": nativeNeon };

export function r2Files(bucket: R2Bucket): Files {
  return {
    put: async (key, body, contentType) => void (await bucket.put(key, body, { httpMetadata: { contentType } })),
    get: async (key) => { const o = await bucket.get(key); return o && { body: new Uint8Array(await o.arrayBuffer()), contentType: o.httpMetadata?.contentType ?? "application/octet-stream" }; },
    delete: async (keys) => { for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000)); },
    list: async (prefix) => {
      const keys: string[] = [];
      for (let cursor: string | undefined; ; ) { const page = await bucket.list({ prefix, ...(cursor ? { cursor } : {}) }); keys.push(...page.objects.map((o) => o.key)); if (!page.truncated) return keys; cursor = page.cursor; }
    },
  };
}
/** Tests replace these to use made-up rules, models and payments. Production only ever has what the expert approved. */
export const shipped: { rules: Rules; embed: Embed | null; detect: Detect | null; scan: Scan | null; payments: Payments | null; models: ((env: Env) => Models) | null } = { rules: new Rules(RuleSet.parse(admitted)), embed: null, detect: null, scan: null, payments: null, models: null };
export const isOn = (value: string | undefined): value is string => Boolean(value) && value !== "off";

/** Sends one email. With no sender set up nothing goes out, and the log says so without saying to whom. */
export async function email(env: Env, to: string, subject: string, text: string): Promise<void> {
  if (isOn(env.EMAIL_FROM)) await env.EMAIL.send({ to, from: env.EMAIL_FROM, subject, text });
  else console.warn(JSON.stringify({ event: "email.not_set_up" }));
}
/** Every model call goes through our AI Gateway, which keeps no copy of what customers say. */
export function modelsFor(env: Env): Models {
  if (shipped.models) return shipped.models(env);
  const models = createModels();
  models.setProvider(createAI({ binding: env.AI, id: env.AI_GATEWAY, collectLog: false }).provider);
  return models;
}
/** Without its model the filter can't find names, so a flow that needs masking stops instead. */
export function detector(env: Env, exports: Exports): Detect {
  if (env.PRIVACY_FILTER !== "on") return async () => { throw new Error("The privacy filter isn't set up."); };
  return both(detectFormats, filterService(exports.PrivacyFilter.getByName("shared")));
}

export async function startClose(env: Env, db: Db, t: Pick<Tenant, "companyId" | "correlationId" | "userId">, period: string): Promise<{ id: string; started: boolean }> {
  const id = closeId(t.companyId, period), params: CloseParams = { companyId: t.companyId, period, correlationId: t.correlationId };
  const startedBy = () => db.tx(t.companyId, (q) => q("INSERT INTO close_jobs (company_id, period, started_by) VALUES ($1,$2,$3) ON CONFLICT (company_id, period) DO UPDATE SET started_by = $3, started_at = now()", [t.companyId, period, t.userId]));
  const [job] = await db.tx(t.companyId, (q) => q("SELECT 1 FROM close_jobs WHERE company_id = $1 AND period = $2", [t.companyId, period]));
  if (!job) await startedBy(); // before the run, which reads it
  const [opened] = job ? await db.tx(t.companyId, (q) => q("SELECT 1 FROM period_reopenings r JOIN close_jobs j ON j.company_id = r.company_id AND j.period = r.period WHERE r.company_id = $1 AND r.period = $2 AND r.reopened_at > j.started_at", [t.companyId, period])) : [];
  const again = !job || Boolean(opened); // no record of it (new, or a sandbox that was emptied), or the month was opened again. Then a finished run starts over
  try { await env.MONTHLY_CLOSE.create({ id, params }); return { id, started: true }; } catch (error) {
    const running = await env.MONTHLY_CLOSE.get(id).catch(() => { throw error; });
    const status = await running.status();
    // It ended without closing the month, so the same run starts again. A finished close stays finished.
    const ended = (again && status.status === "complete") || ["errored", "terminated"].includes(status.status) || (status.status === "complete" && (status.output as { end?: string } | undefined)?.end !== "closed");
    if (ended) { await startedBy(); await running.restart(); }
    return { id, started: ended };
  }
}
export function coreFor(env: Env, exports: Exports): Core {
  const db = openDb(env.DATABASE_URL), embed = shipped.embed ?? workersAiEmbed(env);
  return createCore({
    db, rules: shipped.rules, files: r2Files(env.FILES), adapters, baseUrl: env.BASE_URL, keys: keyRing(env.SIGNING_KEY, env.SIGNING_KEY_PREVIOUS),
    stopped: async (companyId) => await exports.Coordinator.getByName(WORKER).stopped(companyId),
    startClose: (t, period) => startClose(env, db, t, period),
    closeRun: async (companyId, period) => {
      const run = await env.MONTHLY_CLOSE.get(closeId(companyId, period)).catch(() => null);
      if (!run) return null;
      const s = await run.status();
      return { status: s.status === "complete" || s.status === "errored" || s.status === "terminated" ? s.status : "running", end: (s.output as { end?: string } | undefined)?.end ?? null };
    },
    cancelClose: async (companyId, period) => { await (await env.MONTHLY_CLOSE.get(closeId(companyId, period))).terminate(); },
    // Named from the verified company and person, never from anything a caller typed.
    drafts: {
      get: async (t, period) => await exports.ReviewDraft.getByName(draftName(t)).read(period),
      put: async (t, period, draft) => await exports.ReviewDraft.getByName(draftName(t)).save(period, draft),
    },
    wakeClose: async (companyId, period) => {
      try { await (await env.MONTHLY_CLOSE.get(closeId(companyId, period))).sendEvent({ type: "changed", payload: {} }); }
      catch (error) { console.log(JSON.stringify({ event: "close.not_waiting", period, message: safeError(error) })); } // no close is running for that month
    },
    startIngest: async (companyId, documentId) => {
      const id = ingestId({ companyId, documentId });
      try { await env.INGEST.create({ id, params: { companyId, documentId } }); } catch (error) {
        const run = await env.INGEST.get(id).catch(() => { throw error; });
        if (["errored", "terminated"].includes((await run.status()).status)) await run.restart();
      }
    },
    workerStopped: async (worker, companyId) => await exports.Coordinator.getByName(worker).stopped(companyId),
    takeRate: async (key, perMinute) => await exports.Coordinator.getByName(`rates:${key}`).take(key, perMinute),
    scan: shipped.scan ?? (isOn(env.FILE_SCANNER_URL) ? webScanner({ url: env.FILE_SCANNER_URL, key: env.FILE_SCANNER_KEY }) : null),
    embed, privacy: { detect: shipped.detect ?? detector(env, exports), actions: ACTIONS },
    payments: shipped.payments ?? (isOn(env.STRIPE_SECRET_KEY) ? stripe({ secretKey: env.STRIPE_SECRET_KEY, priceId: env.STRIPE_PRICE_ID, meterEvent: "accepted_close" }) : null),
    searchRules: (t, question) => searchRules(embed, db, t, question, shipped.rules.for(t).set.documents),
  });
}
export const required = (value: string | undefined, name: string): string => {
  if (!value) throw new AppError("UNAVAILABLE", `${name} isn't set up.`);
  return value;
};
