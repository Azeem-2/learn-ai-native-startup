// The Privacy Filter runs in its own small container beside the Worker, because its weights don't fit in one.
// It has no internet access, keeps nothing, and sleeps when nobody asks.
import { DurableObject } from "cloudflare:workers";

const PORT = 8080, SLEEP_MS = 10 * 60_000, TRIES = 40;
export class PrivacyFilter extends DurableObject<Env> {
  override async fetch(request: Request): Promise<Response> {
    const box = this.ctx.container;
    if (!box) return new Response("There is no container.", { status: 503 });
    if (!box.running) box.start({ enableInternet: false });
    await box.setInactivityTimeout(SLEEP_MS);
    const body = await request.text(), path = new URL(request.url).pathname;
    for (let i = 0; i < TRIES; i++) { // the model takes a while to load after a cold start
      try { const r = await box.getTcpPort(PORT).fetch(`http://filter${path}`, { method: "POST", headers: { "content-type": "application/json" }, body }); if (r.status !== 503) return r; } catch { /* not listening yet */ }
      await new Promise((done) => setTimeout(done, 500));
    }
    return new Response("The filter didn't start in time.", { status: 503 });
  }
}
