// A made-up shop in Pakistan with the accountant's rule pack, and short ways to write its entries. Nothing here is real.
import { grantAuthority } from "../../src/accounting/authority.ts";
import type { BusinessType, EntityType } from "../../src/accounting/policy.ts";
import { answerRequest } from "../../src/core/approvals.ts";
import { sha256 } from "../../src/core/hash.ts";
import { resolveTenant, type Tenant } from "../../src/core/tenant.ts";
import type { DoorResult } from "../../src/dsor/door.ts";
import { RuleSet, Rules } from "../../src/ksor/rules.ts";
import { setUpCompany } from "../../src/platform/company.ts";
import { testCore as anyCore } from "./core.ts";
import { admin, db, makeShop, type Shop } from "./seed.ts";

/** The product as it is today: the expert has approved no rule, so nothing is booked or matched with no person. */
export const testCore = (over: Parameters<typeof anyCore>[0] = {}) => anyCore({ rules: ifAdmitted(null), ...over });
export type Core = ReturnType<typeof testCore>["core"];
export interface Case { date: string; who: string | null; memo: string; lines: [string, string, string?][]; paper?: boolean }
export interface PkShop extends Shop { partner: string; asUser(id: string): Promise<Tenant> }

/** The reviewer is the accounting partner, unless a test wants nobody. */
export async function makePkShop(x: { entity?: EntityType; business?: BusinessType; partner?: boolean } = {}): Promise<PkShop> {
  const shop = await makeShop("Lahore Shop", "native-neon", (id) => setUpCompany(db, id, "Lahore Shop", "PKR", "PK", { entity: x.entity ?? "sole_proprietor", business: x.business ?? "bakery" }));
  if (x.partner !== false) await grantAuthority(db, shop.id, "operator:test", { user_id: shop.people.reviewer, kind: "partner", may_lock: true, valid_until: null, evidence_ref: "test letter 1" });
  return { ...shop, partner: shop.people.reviewer, asUser: (userId) => resolveTenant(db, { userId, companyId: shop.id, door: "api" }) };
}
/** Another person in the company, with the reviewer role. */
export async function addPerson(shop: Shop, role: "reviewer" | "viewer" | "owner" = "reviewer") {
  const id = `extra_${crypto.randomUUID().slice(0, 8)}`;
  await admin(`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1, $1, $2, true, now(), now())`, [id, `${id}@example.test`]);
  await admin(`INSERT INTO auth.member (id, "organizationId", "userId", role, "createdAt") VALUES (gen_random_uuid()::text, $1, $2, $3, now())`, [shop.id, id, role]);
  return id;
}
export async function paper(core: Core, shop: Shop, what: string): Promise<string> {
  const id = await sha256(what), r = await core.door.command(await shop.as("owner"), "attach_document", { objectKey: `company/${shop.id}/receipts/${id}`, sha256: id, contentType: "image/png" }, `paper-${id.slice(0, 20)}`);
  if (r.status !== "committed") throw new Error(JSON.stringify(r));
  return r.result.documentId as string;
}
export const put = async (core: Core, shop: Shop, c: Case, over: Record<string, unknown> = {}, who: "owner" | "reviewer" = "owner"): Promise<DoorResult> =>
  core.door.command(await shop.as(who), "post_entry", { date: c.date, memo: c.memo, counterparty: c.who, documentId: c.paper === false ? null : await paper(core, shop, `${c.memo}${c.date}${c.who}${JSON.stringify(c.lines)}`),
    lines: c.lines.map(([account, amount, currency]) => ({ account, amount, currency: currency ?? "PKR" })), ...over }, `put-${crypto.randomUUID()}`);
export const agree = async (core: Core, shop: Shop, r: DoorResult) => {
  if (r.status !== "needs_approval") throw new Error(`Expected a request, and got ${JSON.stringify(r)}`);
  return answerRequest(core, await shop.as("reviewer"), r.proposalId, "approve");
};
/** Posts it and has the partner agree. */
export const booked = async (core: Core, shop: Shop, c: Case) => {
  const r = await agree(core, shop, await put(core, shop, c));
  if (r.status !== "committed") throw new Error(`Not booked: ${JSON.stringify(r)}`);
  return r.result.entryId as string;
};
export const says = (r: DoorResult) => ("reasons" in r ? r.reasons.join("\n") : "message" in r ? r.message : "");
/** Closes a month in the database without the product, for tests about what comes after. */
export const closeByHand = async (shop: Shop, period: string) => {
  await admin("UPDATE companies SET rule_pack = NULL WHERE company_id = $1", [shop.id]);
  await admin("INSERT INTO periods (company_id, period, closed_at, close_key) VALUES ($1,$2,now(),'by-hand') ON CONFLICT (company_id, period) DO UPDATE SET closed_at = now(), close_key = 'by-hand'", [shop.id, period]);
  await admin("UPDATE companies SET rule_pack = 'pk-1.1' WHERE company_id = $1", [shop.id]);
};
/** What the product would do once the expert admits rules 1, 3 and 4. Made up, and only for tests. */
export const ifAdmitted = (policies: object[] | null = [{ kind: "applies_in", country: "PK" }, { kind: "post_without_review", currency: "PKR", up_to: "10000.00" }, { kind: "category", counterparties: ["Metro Flour"], direction: "out", account: "5015" }]) =>
  new Rules(RuleSet.parse({ synthetic: true, built_from: "a test", documents: policies === null ? [] : [{ document: "rules/test.md", version: "a".repeat(64), title: "Test", text: "Test", policies }] }));
export { admin, db };
