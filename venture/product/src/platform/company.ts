// A new company and the accounts it starts with. A shop in Pakistan that keeps its books in rupees gets the accountant's rule pack.
import { BUSINESS_TYPES, chartFor, ENTITY_TYPES, packFor, type BusinessType, type EntityType } from "../accounting/policy.ts";
import type { Db } from "../core/db.ts";
import { AppError } from "../core/errors.ts";
import { CHART } from "../api/chart.ts";

export interface Shop { entity: EntityType; business: BusinessType }
/** What kind of business it is, as its owner chose it. Null for a company the pack doesn't cover. */
export function shopOf(country: string, currency: string, x: { entity_type?: unknown; business_type?: unknown }): Shop | null {
  if (!packFor(country, currency)) return null;
  if (!Object.hasOwn(ENTITY_TYPES, String(x.entity_type)) || !Object.hasOwn(BUSINESS_TYPES, String(x.business_type))) throw new AppError("INVALID_INPUT", "Say how the business is registered, and what kind of shop it is.");
  return { entity: x.entity_type as EntityType, business: x.business_type as BusinessType };
}
export async function setUpCompany(db: Db, companyId: string, name: string, currency: string, country: string, shop: Shop | null = null) {
  const pack = shop ? packFor(country, currency) : null, accounts = pack ? chartFor(shop!.entity, shop!.business) : CHART;
  await db.tx(companyId, async (q) => {
    await q("INSERT INTO companies (company_id, name, currency, plan, country, rule_pack, entity_type, business_type) VALUES ($1,$2,$3,'none',$4,$5,$6,$7) ON CONFLICT DO NOTHING", [companyId, name, currency, country, pack, pack && shop!.entity, pack && shop!.business]);
    for (const a of accounts) await q("INSERT INTO accounts (company_id, code, name, kind, owner_only, bank) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING", [companyId, a.code, a.name, a.kind, a.ownerOnly, a.bank ?? false]);
  });
}
