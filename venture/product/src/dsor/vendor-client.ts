// Talks to an outside accounting system for one company. It is written against our simulated vendor
// (test/support/vendor.ts), which copies how cloud accounting APIs usually behave. The QuickBooks Online or Xero
// version starts from here and their own documents, and has to be tested in their sandbox.
import type { Db } from "../core/db.ts";
import { AppError } from "../core/errors.ts";
import type { Keys } from "../core/hash.ts";
import { seal, unseal } from "../core/seal.ts";
import type { Tenant } from "../core/tenant.ts";
import { OutcomeUnknown, PortRefused } from "./port.ts";

export interface VendorSettings { keys: Keys; baseUrl: string; clientId: string; clientSecret: string; fetch?: typeof fetch; wait?(ms: number): Promise<void> }
interface Tokens { access: string; refresh: string; expiresAt: string }
export const VENDOR = "simulated-vendor";
const TIMEOUT = 15_000, TRIES = 4;
const use = `connection:${VENDOR}`;

export class VendorClient {
  private readonly s: VendorSettings; private readonly db: Db;
  constructor(settings: VendorSettings, db: Db) { this.s = settings; this.db = db; }
  private send(path: string, init: RequestInit) { return (this.s.fetch ?? fetch)(`${this.s.baseUrl}${path}`, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT) }); }
  private async token(body: Record<string, string>): Promise<Tokens & { account: string }> {
    const r = await this.send("/oauth/token", { method: "POST", headers: { authorization: `Basic ${btoa(`${this.s.clientId}:${this.s.clientSecret}`)}`, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
    if (!r.ok) throw new PortRefused("The accounting system no longer accepts our connection. An owner must connect it again.");
    const t = (await r.json()) as { access_token: string; refresh_token: string; expires_in: number; account_id: string };
    return { access: t.access_token, refresh: t.refresh_token, expiresAt: new Date(Date.now() + (t.expires_in - 60) * 1000).toISOString(), account: t.account_id };
  }
  /** The last step of connecting: the code from the vendor's own page becomes this company's tokens. */
  async exchange(code: string, redirectUri: string): Promise<{ accountRef: string; secret: Record<string, string> }> {
    const { account, ...t } = await this.token({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
    return { accountRef: account, secret: { ...t } };
  }
  /** This company's tokens, found only from the verified company. A refresh holds the row, so two requests never use one refresh token twice. */
  private async access(companyId: string, stale: string | null): Promise<{ account: string; access: string }> {
    return this.db.tx(companyId, async (q) => {
      const [row] = await q("SELECT account_ref, sealed FROM connections WHERE company_id = $1 AND kind = $2 FOR UPDATE", [companyId, VENDOR]);
      if (!row) throw new PortRefused("This company's accounting system isn't connected.");
      const kept = JSON.parse(await unseal(this.s.keys, companyId, use, row.sealed)) as Tokens;
      if (kept.access !== stale && Date.parse(kept.expiresAt) > Date.now()) return { account: row.account_ref, access: kept.access };
      const { account, ...fresh } = await this.token({ grant_type: "refresh_token", refresh_token: kept.refresh });
      if (account !== row.account_ref) throw new PortRefused("The connection now points at another account. An owner must connect it again.");
      await q("UPDATE connections SET sealed = $3, updated_at = now() WHERE company_id = $1 AND kind = $2", [companyId, VENDOR, await seal(this.s.keys, companyId, use, JSON.stringify(fresh))]);
      return { account, access: fresh.access };
    });
  }
  /** One call. For a change, `key` goes with it, so the vendor does that work at most once. */
  async call<T>(t: Tenant, path: string, change?: { key: string; body: object }): Promise<T> {
    // A read that fails is an ordinary "try again". Only a change can leave us not knowing.
    try { return await this.ask<T>(t, path, change); } catch (error) { if (!change && error instanceof PortRefused) throw new AppError("UNAVAILABLE", error.message); throw error; }
  }
  private async ask<T>(t: Tenant, path: string, change?: { key: string; body: object }): Promise<T> {
    let stale: string | null = null;
    for (let i = 1; ; i++) {
      const { account, access } = await this.access(t.companyId, stale);
      let r: Response, text: string;
      try {
        r = await this.send(`/v1/accounts/${account}${path}`, { headers: { authorization: `Bearer ${access}`, ...(change ? { "content-type": "application/json", "request-id": change.key } : {}) }, ...(change ? { method: "POST", body: JSON.stringify(change.body) } : {}) });
        text = await r.text();
      } catch { // no answer. For a change, we don't know whether it happened, so nobody may send it again blindly
        throw change ? new OutcomeUnknown("The accounting system didn't answer.") : new AppError("UNAVAILABLE", "The accounting system didn't answer. Try again in a minute.");
      }
      if (r.status === 401 && stale === null) { stale = access; continue; } // refused before any work was done
      if (r.status === 429 && i < TRIES) { await (this.s.wait ?? ((ms) => new Promise((ok) => setTimeout(ok, ms))))(Math.min(30, Number(r.headers.get("retry-after")) || 2 ** i) * 1000); continue; } // also refused before any work
      if (r.status === 401 || r.status === 403) throw new PortRefused("The accounting system refused our connection. An owner must connect it again.");
      if (r.status === 429) throw new PortRefused("The accounting system is busy. Nothing was changed. Try again in a few minutes.");
      if (r.status >= 500) throw change ? new OutcomeUnknown(`The accounting system answered ${r.status}.`) : new AppError("UNAVAILABLE", "The accounting system has a problem. Try again in a minute.");
      const body = (() => { try { return JSON.parse(text) as { account_id?: string; message?: string }; } catch { return {}; } })();
      if (r.status === 404 && !change) return null as T;
      if (!r.ok) throw new PortRefused(body.message ?? `The accounting system refused this (${r.status}).`);
      // Row-level security can't help here, so every answer must name the account this company connected.
      if (body.account_id !== account) { console.error(JSON.stringify({ alert: "wrong_account", companyId: t.companyId })); throw change ? new OutcomeUnknown("The answer came from another account.") : new AppError("UNAVAILABLE", "The answer came from another account."); }
      return body as T;
    }
  }
}
