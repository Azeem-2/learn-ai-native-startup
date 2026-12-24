// The real Worker talking to a real Claude model, with made-up rules and made-up people. Only for evals/worker/run.ts.
// The key comes from this computer's .env.models, goes to Anthropic's API only, and is never written anywhere.
import { anthropicMessagesApi } from "@earendil-works/pi-ai/api/anthropic-messages.lazy";
import { createModels, createProvider } from "@earendil-works/pi-ai/models";
import { anthropicProvider } from "@earendil-works/pi-ai/providers/anthropic";
import { env } from "cloudflare:workers";
import { shipped } from "../../src/env.ts";
import { RuleSet, Rules } from "../../src/ksor/rules.ts";
import { MODELS } from "../../src/router/models.ts";
import { Conversation as RealConversation } from "../../src/worker/conversation.ts";
import synthetic from "../../test/fixtures/synthetic-rules.json" with { type: "json" };
import { namesAndFormats, wordEmbed } from "../../test/support/fakes.ts";

shipped.rules = new Rules(RuleSet.parse(synthetic));
/** The gateway's names for the models, sent to Anthropic under Anthropic's own names. LIVE_MODEL changes the main one. */
function live() {
  const { LIVE_KEY, LIVE_MODEL } = env as unknown as { LIVE_KEY: string; LIVE_MODEL: string }, all = anthropicProvider().getModels(), api = anthropicMessagesApi(), real = (id: string) => ({ ...all.find((m) => m.id === id)! });
  const names: Record<string, string> = { [MODELS.main.id]: LIVE_MODEL, [MODELS.small.id]: "claude-haiku-5-5" };
  const models = createModels();
  models.setProvider(createProvider({
    id: "cloudflare", name: "Anthropic, directly", baseUrl: "https://api.anthropic.com",
    auth: { apiKey: { name: "key", resolve: async () => ({ auth: { apiKey: LIVE_KEY }, source: "evals" }) } },
    models: Object.entries(names).map(([ours, theirs]) => ({ ...real(theirs), id: ours, provider: "cloudflare" })) as never,
    api: { stream: (m: { id: string }, c: never, o: never) => api.stream({ ...m, id: names[m.id]! } as never, c, o), streamSimple: (m: { id: string }, c: never, o: never) => api.streamSimple({ ...m, id: names[m.id]! } as never, c, o) } as never,
  }));
  return models;
}
export class Conversation extends RealConversation { protected override models() { return live(); } }
Object.assign(shipped, { embed: wordEmbed, detect: namesAndFormats, scan: async () => "clean", models: live });
export { Coordinator, Dream, Ingest, MonthlyClose, PrivacyFilter, ReviewDraft, default } from "../../src/index.ts";
