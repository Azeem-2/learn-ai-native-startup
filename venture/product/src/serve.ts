// Answers one request, in the Worker itself or in the object that works for it (desk.ts).
import type { Job } from "./index.ts";
import { json, route } from "./api/http.ts";
import { readWebhook, verifyChallenge, type WhatsAppSettings } from "./channels/whatsapp.ts";
import { textUpTo } from "./core/body.ts";
import { AppError, HTTP_STATUS } from "./core/errors.ts";
import { coreFor, isOn, type Exports } from "./env.ts";
import { operatorFor } from "./ops/stores.ts";

export const whatsApp = (env: Env): WhatsAppSettings | null => [env.WHATSAPP_APP_SECRET, env.WHATSAPP_ACCESS_TOKEN, env.WHATSAPP_PHONE_NUMBER_ID, env.WHATSAPP_VERIFY_TOKEN].every(isOn)
  ? { appSecret: env.WHATSAPP_APP_SECRET, accessToken: env.WHATSAPP_ACCESS_TOKEN, phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID, verifyToken: env.WHATSAPP_VERIFY_TOKEN } : null;

const MAX_WEBHOOK = 1_000_000;
export async function serve(request: Request, env: Env, exports: Exports): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/channels/whatsapp") {
    const settings = whatsApp(env);
    try {
      if (!settings) throw new AppError("NOT_FOUND", "WhatsApp isn't set up.");
      if (request.method === "GET") return new Response(verifyChallenge(url, settings));
      const messages = await readWebhook(await textUpTo(request, MAX_WEBHOOK), request.headers.get("x-hub-signature-256"), settings);
      if (messages.length) await env.JOBS.sendBatch(messages.map((message) => ({ body: { kind: "whatsapp", message } satisfies Job }))); // saved first, then answered
      return json({ ok: true });
    } catch (error) {
      if (error instanceof AppError) return json({ error: { code: error.code, message: error.message } }, HTTP_STATUS[error.code]);
      throw error;
    }
  }
  const core = coreFor(env, exports);
  return route(request, env, core, operatorFor(env, exports));
}
