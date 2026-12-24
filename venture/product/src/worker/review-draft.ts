// One person's half-finished review in one company, so they can close the chat and go on later, in any app.
import { DurableObject } from "cloudflare:workers";
import type { Draft } from "../core/app.ts";
import type { Tenant } from "../core/tenant.ts";

export const draftName = (t: Pick<Tenant, "companyId" | "userId">) => `org:${t.companyId}:user:${t.userId}`;
const KEEP_DAYS = 45; // long enough for one month's close.

export class ReviewDraft extends DurableObject<Env> {
  read(period: string): Draft { return this.ctx.storage.kv.get<Draft>(`draft:${period}`) ?? {}; }
  async save(period: string, draft: Draft): Promise<void> {
    if (Object.keys(draft).length) this.ctx.storage.kv.put(`draft:${period}`, draft); else this.ctx.storage.kv.delete(`draft:${period}`);
    await this.ctx.storage.setAlarm(Date.now() + KEEP_DAYS * 86_400_000);
  }
  isEmpty(): boolean { return [...this.ctx.storage.kv.list({ limit: 1 })].length === 0; }
  override async alarm() { await this.erase(); }
  async erase(): Promise<void> { await this.ctx.storage.deleteAll(); }
}
