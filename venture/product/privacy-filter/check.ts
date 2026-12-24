// npm run check. Starts the real service with the real model and asks it one made-up question over HTTP.
import type { AddressInfo } from "node:net";
import { load } from "./detect.ts";
import { serve } from "./server.ts";

let started!: () => void;
const ready = new Promise<void>((r) => { started = r; }), server = serve(ready.then(load).then((f) => f.detect));
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, ask = (body: unknown) => fetch(`${at}/detect`, { method: "POST", body: JSON.stringify(body) }), text = "😀 Paid Maria Okonkwo, call +1 415 555 0134.";
const expect = (what: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)}`); console.log("ok", what); };
expect("503 while it loads", (await ask({ text })).status, 503);
started();
while ((await fetch(`${at}/health`)).status !== 200) await new Promise((r) => setTimeout(r, 300));
const { spans } = (await (await ask({ text })).json()) as { spans: { start: number; end: number; label: string }[] };
expect("finds both, in the right place", spans.map((s) => [text.slice(s.start, s.end), s.label]), [["Maria Okonkwo", "PRIVATE_PERSON"], ["+1 415 555 0134", "PRIVATE_PHONE"]]);
expect("refuses anything else", [(await ask({ words: 1 })).status, (await fetch(`${at}/other`)).status], [400, 404]);
server.close(); process.exit(0);
