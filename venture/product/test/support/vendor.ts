// A made-up accounting system that answers over HTTP the way cloud accounting APIs usually do: OAuth tokens that
// expire and rotate, a rate limit, a request ID for each change, pages, and a closing date. It is not a real vendor.
import type { Account } from "../../src/dsor/port.ts";
import { VENDOR, type VendorSettings } from "../../src/dsor/vendor-client.ts";
import { saveConnection } from "../../src/platform/connections.ts";
import { CHART, db } from "./seed.ts";

const ID = "app-id", SECRET = "app-secret", PAGE = 2; // small, so paging is always tested
interface Books { accounts: Account[]; entries: any[]; closed: string | null; requests: Map<string, object> }
export class Vendor {
  readonly books = new Map<string, Books>(); readonly seen: { path: string; method: string; key: string | null }[] = [];
  /** "before" loses the request, "after" does the work and loses the answer, "busy" says 429, "wrong" answers for another account. */
  failNext: "before" | "after" | "busy" | "error" | "wrong" | null = null;
  busyFor = 0; waited: number[] = [];
  private readonly codes = new Map<string, string>(); private readonly access = new Map<string, { account: string; until: number }>(); private readonly refresh = new Map<string, string>();
  private n = 0;
  account(accounts: Account[] = CHART) { const id = `acct-${crypto.randomUUID().slice(0, 8)}`; this.books.set(id, { accounts, entries: [], closed: null, requests: new Map() }); return id; }
  /** What the vendor's own "Allow" page gives back. */
  allow(account: string) { const code = crypto.randomUUID(); this.codes.set(code, account); return code; }
  expire() { for (const t of this.access.values()) t.until = 0; }
  private issue(account: string) { const a = `at-${crypto.randomUUID()}`, r = `rt-${crypto.randomUUID()}`; this.access.set(a, { account, until: Date.now() + 3600_000 }); this.refresh.set(r, account); return { access_token: a, refresh_token: r, expires_in: 3600, account_id: account }; }
  readonly fetch = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input), h = new Headers(init.headers), method = init.method ?? "GET", json = (body: object, status = 200, headers = {}) => Response.json(body, { status, headers });
    this.seen.push({ path: url.pathname, method, key: h.get("request-id") });
    if (url.pathname === "/oauth/token") {
      if (h.get("authorization") !== `Basic ${btoa(`${ID}:${SECRET}`)}`) return json({}, 401);
      const b = Object.fromEntries(init.body as URLSearchParams), box = b.grant_type === "refresh_token" ? this.refresh : this.codes, given = (b.refresh_token ?? b.code)!, account = box.get(given);
      box.delete(given); // used once: the second use fails, as real ones do
      return account ? json(this.issue(account)) : json({ message: "invalid_grant" }, 400);
    }
    const who = this.access.get((h.get("authorization") ?? "").slice(7)), [, , , account, what, id] = url.pathname.split("/");
    if (!who || who.until < Date.now()) return json({ message: "expired" }, 401);
    if (who.account !== account) return json({ message: "That isn't your account." }, 403);
    if (this.busyFor > 0) { this.busyFor--; return json({}, 429, { "retry-after": "3" }); }
    const b = this.books.get(account!)!, answer = (body: object) => json({ account_id: account, ...body });
    const key = h.get("request-id"), body = method === "POST" ? JSON.parse(init.body as string) : null, fail = this.failNext;
    if (fail && (method === "POST" || fail === "wrong")) this.failNext = null;
    if (fail === "before" && method === "POST") throw new TypeError("connection lost");
    if (fail === "error" && method === "POST") return json({}, 503);
    if (fail === "wrong") return json({ account_id: "acct-someone-else", accounts: [], entries: [], more: false });
    const after = (r: Response) => { if (fail === "after" && method === "POST") throw new TypeError("connection lost"); return r; };
    if (what === "requests") { const r = b.requests.get(id!); return r ? answer({ request: r }) : json({}, 404); }
    if (what === "chart") return answer({ accounts: b.accounts.map((a) => ({ number: a.code, name: a.name, type: a.kind[0]!.toUpperCase() + a.kind.slice(1), detail: null })) });
    if (what === "closing-date") {
      if (body && !b.requests.has(key!)) { b.closed = body.closed_through; b.requests.set(key!, { closed_through: body.closed_through }); }
      return after(answer({ closed_through: b.closed }));
    }
    if (body) {
      const old = b.requests.get(key!) as { entry_id: string } | undefined;
      if (old) return after(answer({ entry: b.entries.find((e) => e.id === old.entry_id) }));
      if (b.closed && body.date <= b.closed) return json({ message: "The books are closed for that date." }, 422);
      const entry = { ...body, id: String(1000 + ++this.n) };
      b.entries.push(entry); b.requests.set(key!, { entry_id: entry.id });
      return after(answer({ entry }));
    }
    const all = b.entries.filter((e) => e.date >= url.searchParams.get("from")! && e.date <= url.searchParams.get("to")!).sort((x, y) => x.date.localeCompare(y.date)), page = Number(url.searchParams.get("page"));
    return answer({ entries: all.slice((page - 1) * PAGE, page * PAGE), more: all.length > page * PAGE });
  }) as unknown as typeof fetch;
  readonly settings: VendorSettings = { keys: ["a-test-signing-key-that-is-not-secret"], baseUrl: "https://vendor.test", clientId: ID, clientSecret: SECRET, fetch: this.fetch, wait: async (ms) => void this.waited.push(ms) };
  /** Connects a made-up company to its own new account, as the owner would. */
  async connect(companyId: string, account = this.account()) {
    const { VendorClient } = await import("../../src/dsor/vendor-client.ts");
    const c = await new VendorClient(this.settings, db).exchange(this.allow(account), "https://ledger.test/connect/books");
    await saveConnection({ db, keys: this.settings.keys }, { companyId, userId: "owner" }, VENDOR, c);
    return account;
  }
}
