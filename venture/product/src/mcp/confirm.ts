// Asking a person inside the chat before a request is rejected. The app shows our plain question. What comes back
// is sealed to one company, one person, one app, one tool and one exact request, for ten minutes. Approving never
// happens this way: the app sends the "yes", so it can't prove that a person pressed it. That is done on our page.
// An app that can't ask gets a link to our own page instead. A code sent back through the chat would pass
// through the model, so a model could confirm its own request.
import { acceptedContent, createRequestStateCodec, inputRequired, type InputRequiredResult, type RequestStateCodec, type ServerContext } from "@modelcontextprotocol/server";
import { z } from "zod";
import { AppError } from "../core/errors.ts";
import { canonical, sha256, type Keys } from "../core/hash.ts";
import type { Tenant } from "../core/tenant.ts";

interface Sealed { tool: string; request: string }
const Confirmed = z.object({ confirm: z.boolean() });
export type Confirmation = "yes" | "no" | "cannot_ask" | InputRequiredResult;

export const confirmations = (keys: Keys, t: Tenant, clientId: string): RequestStateCodec<Sealed> =>
  createRequestStateCodec<Sealed>({ key: `confirm:${keys[0]}`, ttlSeconds: 600, bind: () => JSON.stringify([t.companyId, t.userId, clientId]) });

const canAsk = (ctx: ServerContext) => {
  const can = ((ctx.mcpReq.envelope as Record<string, unknown> | undefined)?.["io.modelcontextprotocol/clientCapabilities"] as { elicitation?: object } | undefined)?.elicitation;
  return Boolean(can) && (Object.keys(can!).length === 0 || "form" in can!); // an empty object means forms
};
export async function confirm(codec: RequestStateCodec<Sealed>, ctx: ServerContext, tool: string, exact: unknown, question: string, yes: string): Promise<Confirmation> {
  if (!canAsk(ctx)) return "cannot_ask";
  const request = await sha256(canonical(exact)), state = ctx.mcpReq.requestState<Sealed>();
  if (state) {
    if (state.tool !== tool || state.request !== request) throw new AppError("INVALID_INPUT", "This confirmation was for a different request. Nothing was done. Ask again.");
    const given = acceptedContent(ctx.mcpReq.inputResponses, "confirm", Confirmed);
    return given?.confirm === true ? "yes" : "no";
  }
  return inputRequired({
    inputRequests: { confirm: inputRequired.elicit({ message: question, requestedSchema: { type: "object", properties: { confirm: { type: "boolean", title: yes, default: false } }, required: ["confirm"] } }) },
    requestState: await codec.mint({ tool, request }, ctx),
  });
}
