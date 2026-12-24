// The real Worker with two changes: scripted model answers, and made-up rules instead of the shipped ones.
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxProvider, type FauxResponseStep } from "@earendil-works/pi-ai/providers/faux";
import { Conversation as RealConversation } from "../../src/worker/conversation.ts";
import { MODELS } from "../../src/router/models.ts";
import { RuleSet, Rules } from "../../src/ksor/rules.ts";
import { shipped } from "../../src/env.ts";
import { namesAndFormats, wordEmbed } from "../support/fakes.ts";
import synthetic from "../fixtures/synthetic-rules.json" with { type: "json" };

shipped.rules = new Rules(RuleSet.parse(synthetic));
export const script: { steps: FauxResponseStep[]; seen: string[] } = { steps: [], seen: [] };

export class Conversation extends RealConversation {
  /** The server dies in the middle of whatever this conversation is doing. */
  crash() { this.ctx.abort("the server died"); }
  protected override models() { return scripted(); }
}
function scripted() {
    const faux = fauxProvider({ provider: "cloudflare", models: Object.values(MODELS).map((m) => ({ id: m.id, input: ["text", "image"], cost: { input: m.input, output: m.output, cacheRead: 0, cacheWrite: 0 } })) });
    faux.setResponses(Array.from({ length: 200 }, (): FauxResponseStep => (context, options, state, model) => {
      script.seen.push(JSON.stringify(context.messages));
      const step = script.steps.shift();
      if (!step) throw new Error("The script has no answer left.");
      return typeof step === "function" ? step(context, options, state, model) : step;
    }));
    const models = createModels();
    models.setProvider(faux.provider);
    return models;
}
Object.assign(shipped, { embed: wordEmbed, detect: namesAndFormats, scan: async () => "clean", models: scripted });
export { Coordinator, Desk, Dream, Ingest, MonthlyClose, PrivacyFilter, ReviewDraft, default } from "../../src/index.ts";
