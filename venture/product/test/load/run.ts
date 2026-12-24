// The load test (step 35): every close starting at once, then people reading and answering while they run.
// It talks to a running Worker over HTTP, with made-up companies that it erases at the end. It uses no model,
// because the close doesn't, so it costs no tokens. On staging it does use requests, Workflows and the database.
//
//   On this computer:  npm run local:db    npm run dev    npm run load
//   On staging:        LEDGER_URL, OPS_KEY, BETTER_AUTH_SECRET (staging's own) and TEST_DATABASE_URL (the staging
//                      branch, never production) set in your terminal, then:
//                      npm run load -- --companies 60 --lines 40      Ask the founder first.
// With no approved rules every entry waits for a person, so a made-up reviewer signs in and approves.
import { mkdirSync, writeFileSync } from "node:fs";
import { createApiKey } from "../../src/api/keys.ts";
import { testCore } from "../support/core.ts";
import { admin, makeShop, type Shop } from "../support/seed.ts";

const URL_ = process.env.LEDGER_URL ?? "http://localhost:8787", local = URL_.includes("localhost"), OPS_KEY = process.env.OPS_KEY ?? "a-local-operator-key-that-protects-nothing";
const opt = (name: string, fallback: number) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : fallback; };
const companies = opt("companies", 20), lines = opt("lines", 10), month = "2026-03";
if (!local && !process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to the staging branch.");
const SECRET = process.env.BETTER_AUTH_SECRET ?? "a-local-secret-that-protects-nothing-0123456789";
if (/prod/.test(URL_)) throw new Error("This is never run against production.");

interface Sample { what: string; ms: number; status: number; code?: string }
const samples: Sample[] = [], wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A signed-in reviewer's cookie, made the way the sign-in system makes it. */
async function signIn(shop: Shop): Promise<string> {
  const token = crypto.randomUUID().replaceAll("-", ""), key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  await admin(`INSERT INTO auth.session (id, token, "userId", "activeOrganizationId", "expiresAt", "createdAt", "updatedAt") VALUES (gen_random_uuid()::text, $1, $2, $3, now() + interval '2 hours', now(), now())`, [token, shop.people.reviewer, shop.id]);
  const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token))).toString("base64");
  return `${URL_.startsWith("https") ? "__Secure-" : ""}better-auth.session_token=${encodeURIComponent(`${token}.${sig}`)}`;
}
async function call(what: string, who: string, method: string, path: string, body?: object) {
  const at = performance.now();
  try {
    const r = await fetch(`${URL_}/api/v1${path}`, { method, headers: { ...(who.startsWith("ldk_") ? { authorization: `Bearer ${who}` } : { cookie: who, origin: new URL(URL_).origin }), "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = (await r.json()) as any;
    samples.push({ what, ms: performance.now() - at, status: r.status, ...(data.error?.code ? { code: data.error.code } : {}) });
    return r.ok ? data : null;
  } catch (e) { samples.push({ what, ms: performance.now() - at, status: 0, code: (e as Error).message }); return null; }
}
const core = testCore().core, shops: { shop: Shop; key: string; person: string; mark: string }[] = [], problems: string[] = [];
console.log(`Making ${companies} made-up companies with ${lines} bank lines each...`);
for (let i = 0; i < companies; i++) {
  const shop = await makeShop(`Load ${i}`), owner = await shop.as("owner"), mark = `SUPPLIER ${String(i).padStart(4, "0")}`;
  await admin("UPDATE companies SET plan = 'pilot' WHERE company_id = $1", [shop.id]);
  await core.door.command(owner, "import_bank_lines", { lines: Array.from({ length: lines }, (_, n) => ({ sourceId: `l${n}`, date: `2026-03-${String((n % 28) + 1).padStart(2, "0")}`, description: `${mark} REF ${n}`, amount: `-${(n + 1) * 3}.50`, currency: "USD" })) }, `load-${shop.id}`);
  shops.push({ shop, mark, person: await signIn(shop), key: (await createApiKey(core, owner, { name: "load test", role: "reviewer", days: 1 })).key });
}
const began = performance.now();
console.log("Every close starts at once, and each one twice.");
await Promise.all(shops.flatMap(({ key }) => [0, 1].map(() => call("start_close", key, "POST", "/closes", { period: month }))));
let closed = 0;
await Promise.all(shops.map(async ({ key, person, mark }) => {
  for (let look = 0; look < 200; look++) {
    const s = await call("close_status", key, "GET", `/closes/${month}`);
    if (s?.closed) { closed++; return; }
    if (s?.waiting_approvals) for (const r of ((await call("list_requests", person, "GET", "/requests"))?.requests ?? []) as { request_id: string }[]) await call("approve", person, "POST", `/requests/${r.request_id}/answer`, { decision: "approve" });
    const open = (await call("list_questions", key, "GET", `/questions?period=${month}`))?.questions as { id: string; question: string }[] | undefined;
    for (const q of open ?? []) {
      if (!q.question.includes(mark)) problems.push("A company was asked about another company's bank line.");
      await call("answer_question", key, "POST", `/questions/${q.id}/answer`, { answer: "Shop supplies", account: "6100" });
    }
    const books = await call("ask_books", key, "GET", `/books?measure=spending&from=2026-03-01&to=2026-03-31&group_by=counterparty`);
    if (/SUPPLIER \d{4}/.test(JSON.stringify(books ?? "")) && JSON.stringify(books).replaceAll(mark, "").match(/SUPPLIER \d{4}/)) problems.push("A company saw another company's supplier.");
    await wait(local ? 1500 : 2500); // a key has a limit for each minute, and this stays under it
  }
}));
const took = (performance.now() - began) / 1000;
for (const { shop } of shops) {
  const [n] = await admin(`SELECT (SELECT count(*) FROM close_jobs WHERE company_id = $1)::int AS closes, (SELECT count(*) FROM bank_lines WHERE company_id = $1)::int AS lines,
    (SELECT count(*) FROM entries WHERE company_id = $1)::int AS entries, (SELECT count(*) FROM proposals WHERE company_id = $1 AND operation = 'close_period')::int AS sign_offs`, [shop.id]);
  if (n!.closes !== 1 || n!.sign_offs !== 1 || n!.entries !== n!.lines) problems.push(`Work was lost or done twice: ${JSON.stringify(n)}`);
}
console.log("Erasing the made-up companies...");
let erased = 0;
for (const { shop } of shops) {
  const r = await fetch(`${URL_}/ops/companies/${shop.id}/erase`, { method: "POST", headers: { authorization: `Bearer ${OPS_KEY}`, "x-operator": "load-test", "content-type": "application/json" }, body: JSON.stringify({ confirm: shop.id, reason: "End of a load test with made-up companies" }) });
  if (r.ok) erased++; else problems.push(`A made-up company wasn't erased: ${r.status} ${(await r.text()).slice(0, 200)}`);
}
const at = (ms: number[], p: number) => Math.round(ms.sort((a, b) => a - b)[Math.min(ms.length - 1, Math.floor(ms.length * p))] ?? 0), kinds = [...new Set(samples.map((s) => s.what))];
const bad = samples.filter((s) => s.status !== 200), codes = Object.entries(Object.groupBy(bad, (s) => `${s.what} ${s.status} ${s.code ?? ""}`)).map(([k, v]) => `- ${k}: ${v!.length}`);
const text = `# Load run, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC

Where: ${local ? "this computer (`cf dev`, with PGlite, which runs one statement at a time). It tests that the work is right when everything happens at once. It says nothing about speed on Cloudflare or Neon." : "staging"}

${companies} made-up companies, ${lines} bank lines each. Every close started at the same moment, twice. Model cost: none, the close uses no model.

| | |
| --- | --- |
| Months closed and signed off | ${closed} of ${companies} |
| Time until the last one did | ${took.toFixed(0)} s |
| Requests | ${samples.length} |
| Requests that failed | ${bad.length} |
| Times a company saw anything of another's, or work was lost or done twice | ${problems.length} |
| Made-up companies erased at the end | ${erased} of ${companies} |

| Request | Count | Half within | 95% within | Slowest |
| --- | --- | --- | --- | --- |
${kinds.map((k) => { const ms = samples.filter((s) => s.what === k).map((s) => s.ms); return `| ${k} | ${ms.length} | ${at(ms, 0.5)} ms | ${at(ms, 0.95)} ms | ${at(ms, 1)} ms |`; }).join("\n")}

${codes.length ? `## Failures\n\n${codes.join("\n")}\n` : ""}${problems.length ? `\n## Problems\n\n${[...new Set(problems)].map((p) => `- ${p}`).join("\n")}\n` : ""}`;
const out = new URL("./reports/", import.meta.url); mkdirSync(out, { recursive: true });
writeFileSync(new URL(`${local ? "local" : "staging"}.md`, out), text);
console.log(text);
process.exitCode = problems.length || closed < companies ? 1 : 0;
