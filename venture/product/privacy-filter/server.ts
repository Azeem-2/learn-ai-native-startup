// The whole service: POST /detect takes { text } and answers { spans }. It keeps nothing and logs no text.
import { createServer } from "node:http";
import { z } from "zod";
import { load, type Span } from "./detect.ts";

/** caution: 0 is the model's own setting. Higher marks more. See decode.ts and docs/privacy-filter-eval.md. */
export const Ask = z.object({ text: z.string().max(200_000), caution: z.number().min(0).max(10).default(0) });
export const Answer = z.object({ spans: z.array(z.object({ start: z.int().min(0), end: z.int().positive(), label: z.string(), score: z.number().min(0).max(1) })) });
type Detect = (text: string, caution: number) => Promise<Span[]>;

export function serve(ready: Promise<Detect>) {
  let detect: Detect | null = null, failed = false, line: Promise<unknown> = Promise.resolve();
  ready.then((d) => { detect = d; }, (e: Error) => { failed = true; console.error(JSON.stringify({ event: "filter.load_failed", message: e.message })); });
  return createServer(async (req, res) => {
    const send = (status: number, body: object) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (req.method === "GET" && req.url === "/health") return send(detect ? 200 : 503, { ready: Boolean(detect) });
    if (req.method !== "POST" || req.url !== "/detect") return send(404, { error: "There is no such address." });
    if (!detect) return send(failed ? 500 : 503, { error: failed ? "The model can't be loaded." : "The model is still loading." });
    try {
      const parts: Buffer[] = []; let size = 0;
      for await (const p of req) { size += p.length; if (size > 1_000_000) return send(413, { error: "The text is too long." }); parts.push(p); }
      const asked = Ask.safeParse(JSON.parse(Buffer.concat(parts).toString("utf8")));
      if (!asked.success) return send(400, { error: "Send { text }, at most 200,000 characters." });
      const began = Date.now(), work = line.then(() => detect!(asked.data.text, asked.data.caution)); // one at a time, so memory stays flat
      line = work.catch(() => undefined);
      const answer = Answer.parse({ spans: await work });
      console.log(JSON.stringify({ event: "filter.detect", characters: asked.data.text.length, spans: answer.spans.length, ms: Date.now() - began }));
      return send(200, answer);
    } catch (e) { console.error(JSON.stringify({ event: "filter.failed", kind: (e as Error).name })); return send(e instanceof SyntaxError ? 400 : 500, { error: "It couldn't be read." }); }
  });
}
if (process.argv[1]?.endsWith("server.ts")) serve(load().then((f) => f.detect)).listen(Number(process.env.PORT ?? 8080), () => console.log(JSON.stringify({ event: "filter.listening" })));
