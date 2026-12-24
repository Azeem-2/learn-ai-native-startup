// Where a request does its work. Cloudflare's free plan stops a plain request after 10 ms of computing, and an AI
// app's request needs about 30. A Durable Object gets 30 seconds on every plan, so the Worker can hand requests to this
// one. It runs the very same code, and it keeps nothing: no company, no sign-in and no row outlives its request.
// With WORK_IN=worker the Worker does the work itself. Use that on a paid plan, where one object would be a queue.
import { safeError } from "./core/log.ts";
import { DurableObject } from "cloudflare:workers";
import type { Exports } from "./env.ts";
import { serve } from "./serve.ts";

export class Desk extends DurableObject<Env> {
  override fetch(request: Request): Promise<Response> { return serve(request, this.env, this.ctx.exports as Exports); }
}

/** One object is enough while the product is small, and one alone can't use up the free plan's daily hours. */
export async function atDesk(request: Request, exports: Exports): Promise<Response> {
  try {
    return await exports.Desk.getByName("requests", { locationHint: "enam" }).fetch(request); // beside the database
  } catch (error) {
    // It may have stopped halfway, so nothing here tries again. Every change has its own key, so asking again is safe.
    console.error(JSON.stringify({ event: "desk.failed", message: safeError(error) }));
    return Response.json({ error: { code: "UNAVAILABLE", message: "Something went wrong, so we can't say it was done. Check before you try again." } }, { status: 503, headers: { "retry-after": "5", "cache-control": "no-store" } });
  }
}
