// The AI Worker on Pi Durable. One Durable Object for each conversation, named from the company and the
// conversation, so no two ever share state. It sleeps between messages and costs nothing while it waits.
import { DurableObject } from "cloudflare:workers";
import { Harness, createRegistry } from "@earendil-works/pi-durable";
import type { Models } from "@earendil-works/pi-ai/models";
import { Lifecycle } from "agents/lifecycle";
import { PiHarness } from "agents/harness/pi";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { asAgent, resolveTenant, type Door, type Tenant } from "../core/tenant.ts";
import { TOOLS, runTool } from "../tools/index.ts";
import { MODELS, choose, priceOf, type DataClass } from "../router/models.ts";
import { coreFor, modelsFor } from "../env.ts";
import { requirePaid } from "../billing/plans.ts";
import { recall } from "../learning/learning.ts";
import { assign, finish, planContext, type Assignment } from "../platform/assign.ts";
import { WORKERS } from "../platform/registry.ts";
import { protect } from "../privacy/privacy.ts";
import { safeError } from "../core/log.ts";
import { INSTRUCTIONS, INSTRUCTIONS_VERSION } from "./instructions.ts";

export const WORKER = "bookkeeper";
const ROUTE = choose("conversation", "customer-financial"), PHOTO = choose("read_receipt", "customer-financial");
const piModel = (m: { id: string }) => ({ provider: "cloudflare", id: m.id }) as never;
const DAILY_BUDGET_USD = 2; // for each company, so a fault or an attack can't run up a bill
const MAX_TURNS = 12;

export interface Incoming {
  userId: string; companyId: string; door: Door;
  /** The sender's own ID for this message, so one delivered twice is handled once. */
  messageId: string;
  text: string;
  files?: { receiptId: string; mimeType: "image/jpeg" | "image/png" | "application/pdf"; base64: string }[];
}
interface Work { assignment: Assignment; lessons?: string }
export const conversationName = (companyId: string, userId: string, channel: string) => `company:${companyId}:conversation:${channel}:${userId}`;

export class Conversation extends DurableObject<Env> {
  protected models(): Models {
    return modelsFor(this.env);
  }
  protected core(): Core { return coreFor(this.env, this.ctx.exports); }
  private readonly registry = createRegistry();
  private readonly pi = new PiHarness({
    harness: ({ storage, context, instrument }) => {
      this.registry.install({ name: "ledger-desk", // A section is read fresh each time, so a running conversation gets new instructions after a release.
        sections: [{ key: "bookkeeper", tag: false, render: () => INSTRUCTIONS }, { key: "lessons", render: async () => (await this.work())?.lessons }], tools: this.tools() });
      return Harness.open(storage, instrument({ models: this.models(), registry: this.registry, settings: { toolExecution: "sequential" } }), context);
    },
    defaults: { model: piModel(ROUTE.model), thinkingLevel: "low", maxTurns: MAX_TURNS },
  });
  readonly lifecycle = Lifecycle.install(this).use(this.pi);

  /** The person this conversation belongs to, checked against the database on every use. */
  private async tenant(): Promise<Tenant> {
    const who = await this.ctx.storage.get<{ userId: string; companyId: string; door: Door }>("who");
    if (!who) throw new AppError("UNAUTHENTICATED", "This conversation has no owner yet.");
    const correlationId = (await this.work())?.assignment.correlationId ?? this.ctx.id.name ?? this.ctx.id.toString();
    return asAgent(await resolveTenant(this.core().db, { ...who, correlationId }), WORKER);
  }
  /** The piece of work the model is on now. Messages are answered in order, so it is the one pi says is running. */
  private async work(): Promise<Work | undefined> {
    const now = (await this.pi.pending()).find((p) => p.status === "running");
    return now && this.ctx.storage.get<Work>(`work:${now.operationId}`);
  }
  private tools() {
    return TOOLS.map((def) => ({
      name: def.name, description: def.description, parameters: z.toJSONSchema(def.input as z.ZodType, { io: "input" }) as never,
      replay: "safe" as const, // safe because the key below survives a crash, and the door does each key's work once
      execute: async (args: unknown, api: { memo<T>(key: string, value: T, context: never): Promise<T> }, context: never) => {
        const key = await api.memo("idempotency-key", crypto.randomUUID() as string, context); // saved before any outside call
        try {
          const t = await this.tenant(), { data, text } = await runTool(def.name, args, { core: this.core(), t, key });
          return { output: [{ type: "text" as const, text: JSON.stringify({ books_of: t.companyName, summary: text, ...data }).slice(0, 30_000) }] };
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          return { output: [{ type: "text" as const, text: `${error.code}: ${error.message}` }], isError: true };
        }
      },
    }));
  }

  /** Saves the message and returns at once. Messages sent together are answered one after the other. */
  async receive(m: Incoming): Promise<{ operationId: string } | { refused: string }> {
    const name = this.ctx.id.name ?? "";
    if (!name.startsWith(`company:${m.companyId}:conversation:`) || !name.endsWith(`:${m.userId}`)) throw new AppError("FORBIDDEN", "This conversation belongs to someone else.");
    const tenant = await resolveTenant(this.core().db, { userId: m.userId, companyId: m.companyId, door: m.door });
    const refused = await this.ctx.exports.Coordinator.getByName(WORKER).admit(tenant.companyId, DAILY_BUDGET_USD);
    if (refused) return { refused };
    try { await requirePaid(this.core().db, tenant.companyId, this.core().baseUrl); } catch (error) { if (error instanceof AppError) return { refused: error.message }; throw error; }
    const said = (await protect(this.core(), tenant.companyId, "conversation", m.text.slice(0, 8000))).text;
    if (!(await this.ctx.storage.get(`work:${m.messageId}`))) {
      const assignment = await assign({ db: this.core().db, stopped: this.core().workerStopped }, tenant, { id: `${name}:${m.messageId}`, activity: "conversation", data: "customer-financial" });
      const lessons = await recall(this.core(), assignment, said);
      const plan = planContext([{ name: "instructions", text: INSTRUCTIONS, must: true }, { name: "message", text: said, must: true }, ...lessons.map((text, i) => ({ name: `lesson ${i + 1}`, text }))], WORKERS[WORKER].contextTokens);
      const kept = plan.parts.filter((p) => p.name.startsWith("lesson")).map((p) => `- ${p.text}`);
      await this.ctx.storage.put(`work:${m.messageId}`, { assignment, ...(kept.length ? { lessons: `What this company's owner approved you to know. An approved rule or the person in front of you always wins over it.\n${kept.join("\n")}` } : {}) } satisfies Work);
    }
    await this.ctx.storage.put("last", Date.now());
    await this.ctx.storage.put("who", { userId: tenant.userId, companyId: tenant.companyId, door: tenant.door });
    const receipts = (m.files ?? []).map((f) => `[The person attached a file. Its receipt_id is ${f.receiptId}.]`);
    const images = (m.files ?? []).filter((f) => f.mimeType !== "application/pdf").map((f) => ({ type: "image" as const, mimeType: f.mimeType, data: f.base64 }));
    const content = [{ type: "text" as const, text: [said, ...receipts].filter(Boolean).join("\n") || "[A file with no message]" }, ...images];
    if (images.length || (await this.pi.pending()).length === 0) await this.pi.sessions.get("1").setModel(piModel((images.length ? PHOTO : ROUTE).model)); // set each time: a conversation keeps the model it had
    const { operationId } = await this.pi.submit(content as never, { operationId: m.messageId });
    return { operationId };
  }
  /** The answer to one message, when it is ready. */
  async reply(operationId: string): Promise<string> {
    let result = (await this.pi.wait(operationId)) as { status: string; text?: string; reason?: string }, standIn = false;
    if (result.reason === "model_error" && ROUTE.fallback) ({ result, standIn } = await this.askStandIn(operationId, result, ROUTE.fallback));
    await this.recordUsage(operationId, standIn);
    const work = await this.ctx.storage.get<Work>(`work:${operationId}`);
    if (work) await finish(this.core().db, work.assignment.companyId, work.assignment.id, result.status === "done" ? null : "failed");
    return result.text?.trim() || "I couldn't finish that. Please try again, or ask your reviewer.";
  }
  /** The first choice couldn't be reached. The stand-in goes on from what is already done, so no tool runs a second time. */
  private async askStandIn<R extends { status: string }>(operationId: string, failed: R, model: { id: string }): Promise<{ result: R; standIn: boolean }> {
    const again = `${operationId}:stand-in`;
    try {
      const work = await this.ctx.storage.get<Work>(`work:${operationId}`);
      if (work) await this.ctx.storage.put(`work:${again}`, work);
      await this.pi.sessions.get("1").setModel(piModel(model));
      await this.pi.continue({ operationId: again });
      return { result: (await this.pi.wait(again)) as unknown as R, standIn: true };
    } catch (error) {
      console.error(JSON.stringify({ event: "stand_in_failed", operationId, why: safeError(error) })); // another message is already being answered, for example
      return { result: failed, standIn: false };
    } finally { await this.pi.sessions.get("1").setModel(piModel(ROUTE.model)); }
  }
  /** Writes what this message used, once, and counts it against today's budget. */
  private async recordUsage(operationId: string, standIn = false) {
    const { models } = (await (await this.pi.pi()).usage(BACKGROUND_CONTEXT)) as unknown as { models: Record<string, { input: number; output: number; cacheRead?: number; cacheWrite?: number; cost: { total: number } }> };
    const before = (await this.ctx.storage.get<Record<string, { input: number; output: number; cost: number }>>("usage")) ?? {}, now: typeof before = {};
    const t = await this.tenant(), work = (await this.ctx.storage.get<Work>(`work:${operationId}`))?.assignment, correlationId = work?.correlationId ?? t.correlationId, dataClass: DataClass = "customer-financial";
    for (const [model, u] of Object.entries(models)) {
      const total = { input: u.input + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0), output: u.output, cost: u.cost.total }, old = before[model] ?? { input: 0, output: 0, cost: 0 };
      now[model] = total;
      if (total.input === old.input && total.output === old.output) continue;
      const key = `${t.companyId}:${this.ctx.id.name}:${operationId}:${model}`, cost = total.cost - old.cost || priceOf(model, total.input - old.input, total.output - old.output); // never zero, or the daily budget would never stop anything
      await this.core().db.tx(t.companyId, (q) => q(`INSERT INTO usage_rows (company_id, key, job_id, correlation_id, kind, worker, model, data_class, tokens_in, tokens_out, cost_usd, fallback_from, fallback_reason) VALUES ($1,$2,$3,$4,'conversation',$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`,
        [t.companyId, key, work?.id ?? operationId, correlationId, `${WORKER}@${INSTRUCTIONS_VERSION}`, model, dataClass, total.input - old.input, total.output - old.output, cost.toFixed(8), ...(standIn && !model.endsWith(ROUTE.model.id) ? [ROUTE.model.id, "model_error"] : [null, null])]));
      await this.ctx.exports.Coordinator.getByName(WORKER).spend(t.companyId, key, cost);
    }
    await this.ctx.storage.put("usage", now);
  }
  /** How many tables still hold rows, for the check after a deletion. */
  holds(): number {
    const tables = this.ctx.storage.sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").toArray().map((r) => r.name);
    return tables.filter((t) => this.ctx.storage.sql.exec(`SELECT 1 FROM "${t}" LIMIT 1`).toArray().length > 0).length;
  }
  /** Forgets the conversation when its last message is older than this moment. What it recorded in the books stays there. */
  async forgetIfIdle(before: number): Promise<boolean> {
    const last = await this.ctx.storage.get<number>("last");
    if (last === undefined || last >= before || (await this.pi.pending()).length) return false;
    await this.erase();
    return true;
  }
  /** For deletion: forgets the whole conversation. */
  async erase() { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); }
}
