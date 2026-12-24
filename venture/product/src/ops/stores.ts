// The real stores and switches behind the operator's routes.
import { Pool } from "pg";
import type { Exports } from "../env.ts";
import { conversationName, WORKER } from "../worker/conversation.ts";
import { draftName } from "../worker/review-draft.ts";
import { closeId } from "../workflows/ids.ts";
import { WORKERS } from "../platform/registry.ts";
import type { Stores } from "./erase.ts";
import type { Switches } from "./ops.ts";

export function operatorFor(env: Env, exports: Exports): { stores: Stores; switches: Switches } {
  const desk = (worker: string) => exports.Coordinator.getByName(worker);
  const talk = (company: string, user: string, channel: string) => exports.Conversation.getByName(conversationName(company, user, channel));
  return {
    switches: {
      stop: async (worker, company, reason, by) => await desk(worker).stop(company, reason, by),
      resume: async (worker, company) => await desk(worker).resume(company),
      setLife: async (worker, state, reason, by) => await desk(worker).setLife(state, reason, by),
    },
    stores: {
      stopWork: async (company) => { for (const w of Object.keys(WORKERS)) await desk(w).stop(company, "This company is being erased.", "system:erasure"); },
      eraseConversation: async (company, user, channel) => await talk(company, user, channel).erase(),
      conversationIsEmpty: async (company, user, channel) => (await talk(company, user, channel).holds()) === 0,
      eraseDraft: async (companyId, userId) => await exports.ReviewDraft.getByName(draftName({ companyId, userId })).erase(),
      endRuns: async (company, periods) => {
        let ended = 0;
        for (const period of periods) {
          const run = await env.MONTHLY_CLOSE.get(closeId(company, period)).catch(() => null);
          if (run && !["complete", "errored", "terminated"].includes((await run.status()).status)) { await run.terminate(); ended++; }
        }
        return ended;
      },
      forget: async (company) => { for (const w of new Set([...Object.keys(WORKERS), WORKER])) await desk(w).forget(company); },
      signIn: async (work) => {
        const pool = new Pool({ connectionString: env.AUTH_DATABASE_URL, max: 1 });
        pool.on("error", () => undefined);
        const client = await pool.connect();
        client.on("error", () => undefined);
        try {
          await client.query("BEGIN");
          const done = await work(async (text, params) => (await client.query(text, params)).rows);
          await client.query("COMMIT");
          return done;
        } catch (error) { await client.query("ROLLBACK").catch(() => undefined); throw error; } finally { client.release(); await pool.end().catch(() => undefined); }
      },
    },
  };
}
