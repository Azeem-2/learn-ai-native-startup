// One question to one model, for work that isn't a conversation. It picks the model by policy, falls back only
// inside the policy, and writes what was used, with the reason for any fallback.
import type { Models } from "@earendil-works/pi-ai/models";
import type { Db } from "../core/db.ts";
import type { Assignment } from "../platform/assign.ts";
import { choose, MODELS, priceOf, ROUTES, type Activity, type DataClass, type ModelEntry, type Registry, type Routes } from "./models.ts";

export interface Answer { text: string; model: string; costUsd: number }
export interface Caller { db: Db; models: Models; registry?: Registry; routes?: Routes }

/** The JSON object in a model's answer, or null. Check its shape before you use it. */
export const jsonIn = (text: string): unknown => { const m = /\{[\s\S]*\}/.exec(text); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } };
export async function askModel(c: Caller, a: Assignment, x: { activity: Activity; data: DataClass; system: string; user: string; maxTokens: number; key: string }): Promise<Answer> {
  const { model, fallback } = choose(x.activity, x.data, c.registry ?? MODELS, c.routes ?? ROUTES);
  const once = async (m: ModelEntry, from: { model: string; why: string } | null): Promise<Answer> => {
    const found = c.models.getModel("cloudflare", m.id);
    if (!found) throw new Error(`The model ${m.id} isn't set up.`);
    const r = await c.models.completeSimple(found, { systemPrompt: x.system, messages: [{ role: "user", content: x.user, timestamp: Date.now() }] }, { maxTokens: x.maxTokens });
    const tokensIn = r.usage.input + (r.usage.cacheRead ?? 0) + (r.usage.cacheWrite ?? 0), costUsd = r.usage.cost.total || priceOf(m.id, tokensIn, r.usage.output);
    await c.db.tx(a.companyId, (q) => q(`INSERT INTO usage_rows (company_id, key, job_id, correlation_id, kind, worker, model, data_class, tokens_in, tokens_out, cost_usd, fallback_from, fallback_reason)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT DO NOTHING`, [a.companyId, `${a.id}:${x.key}:${m.id}`, a.id, a.correlationId, x.activity, `${a.worker}@${a.workerVersion}`, m.id, x.data, tokensIn, r.usage.output, costUsd.toFixed(8), from?.model ?? null, from?.why ?? null]));
    if (r.stopReason === "error" || r.stopReason === "aborted") throw new Error(r.errorMessage ?? "The model gave no answer.");
    return { text: r.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("").trim(), model: m.id, costUsd };
  };
  try { return await once(model, null); } catch (error) {
    if (!fallback || fallback.id === model.id) throw error;
    return once(fallback, { model: model.id, why: (error as Error).message.slice(0, 200) });
  }
}
