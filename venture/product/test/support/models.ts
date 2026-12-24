// Scripted model answers for code that asks a model one question. No key, no network.
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, type FauxResponseStep } from "@earendil-works/pi-ai/providers/faux";
import { MODELS, type Registry } from "../../src/router/models.ts";

export type Reply = string | Error | ((asked: { model: string; user: string }) => string);
export function scriptedModels(replies: Reply[], registry: Registry = MODELS) {
  const asked: { model: string; user: string }[] = [];
  const faux = fauxProvider({ provider: "cloudflare", models: Object.values(registry).map((m) => ({ id: m.id, input: ["text"], cost: { input: m.input, output: m.output, cacheRead: 0, cacheWrite: 0 } })) });
  faux.setResponses(Array.from({ length: 100 }, (): FauxResponseStep => (context, _options, _state, model) => {
    const content = context.messages.at(-1)!.content, user = typeof content === "string" ? content : content.map((p) => ("text" in p ? p.text : "")).join("");
    const call = { model: model.id, user }, reply = replies.shift();
    asked.push(call);
    if (reply === undefined) throw new Error("The script has no answer left.");
    if (reply instanceof Error) throw reply;
    return fauxAssistantMessage(fauxText(typeof reply === "string" ? reply : reply(call)));
  }));
  const models = createModels();
  models.setProvider(faux.provider);
  return { models, asked };
}
