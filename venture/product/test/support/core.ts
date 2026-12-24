// The product core for tests: real Postgres, files in memory, and a record of what was started or woken.
import { createCore, type Core, type Draft, type Files } from "../../src/core/app.ts";
import type { Tenant } from "../../src/core/tenant.ts";
import { FakeLedger } from "../../src/dsor/fake.ts";
import { nativeNeon } from "../../src/dsor/native-neon.ts";
import { runTool } from "../../src/tools/index.ts";
import { sha256 } from "../../src/core/hash.ts";
import type { Payments } from "../../src/billing/payments.ts";
import { ACTIONS } from "../../src/privacy/privacy.ts";
import { namesAndFormats, wordEmbed } from "./fakes.ts";
import { CHART, db, syntheticRules } from "./seed.ts";

export class MemoryFiles implements Files {
  readonly kept = new Map<string, { body: Uint8Array; contentType: string }>();
  async put(key: string, body: Uint8Array, contentType: string) { this.kept.set(key, { body, contentType }); }
  async get(key: string) { return this.kept.get(key) ?? null; }
  async delete(keys: string[]) { for (const k of keys) this.kept.delete(k); }
  async list(prefix: string) { return [...this.kept.keys()].filter((k) => k.startsWith(prefix)); }
}
export function testCore(over: Partial<Parameters<typeof createCore>[0]> = {}) {
  const files = new MemoryFiles(), fake = new FakeLedger(CHART), started: string[] = [], ingests: string[] = [], paid = fakePayments(), woken: string[] = [], drafts = new Map<string, Draft>();
  const core: Core = createCore({
    db, rules: syntheticRules, files, baseUrl: "https://ledger.test", keys: ["a-test-signing-key-that-is-not-secret"],
    adapters: { "native-neon": nativeNeon, fake: () => fake },
    startClose: async (t, period) => { const id = `company:${t.companyId}:close:${period}`; const first = !started.includes(id); if (first) started.push(id); return { id, started: first }; },
    closeRun: async (company, period) => (started.includes(`company:${company}:close:${period}`) ? { status: "running", end: null } : null), cancelClose: async () => undefined,
    drafts: { get: async (t, period) => drafts.get(`${t.companyId}:${t.userId}:${period}`) ?? {}, put: async (t, period, d) => void drafts.set(`${t.companyId}:${t.userId}:${period}`, d) },
    wakeClose: async (company, period) => void woken.push(`${company}:${period}`), searchRules: async () => [],
    startIngest: async (_company, id) => void ingests.push(id), workerStopped: async () => null, takeRate: async () => null, scan: async () => "clean", embed: wordEmbed,
    privacy: { detect: namesAndFormats, actions: ACTIONS }, payments: paid.port, ...over,
  });
  let n = 0;
  const use = (t: Tenant, name: string, input: unknown = {}, key = `test-call-${++n}`) => runTool(name, input, { core, t, key });
  return { core, files, fake, started, woken, use, ingests, paid };
}
/** A processor that remembers what it was asked, and does each key's work once, as the real one does. */
export function fakePayments() {
  const meter = new Map<string, string>(), credits = new Map<string, number>(), refunds = new Map<string, string>(), pages: string[] = [];
  let calls = 0;
  const port: Payments = {
    checkout: async (x) => { pages.push(x.companyId); return { url: `https://pay.test/${x.companyId}` }; },
    reportResult: async (x) => { calls++; meter.set(x.id, x.customer); },
    credit: async (x) => { credits.set(x.key, x.amountMinor); return { ref: `credit-${credits.size}` }; },
    refund: async (x) => { refunds.set(x.key, x.invoice); return { ref: `refund-${refunds.size}` }; },
  };
  return { port, meter, credits, refunds, pages, calls: () => calls };
}
export async function receipt(files: MemoryFiles, companyId: string, content: string) {
  const body = new TextEncoder().encode(content), id = await sha256(body);
  await files.put(`company/${companyId}/receipts/${id}`, body, "image/png");
  return id;
}
