// The accountant's draft limits and chart, for a company with the rule pack (docs/LedgerDesk-Rules-v1.1). They are not approved,
// so they only ever make us ask. What may be done with no person comes from the expert's admitted rules alone.
import type { Account } from "../dsor/port.ts";
import { toUnits } from "../core/money.ts";
import shipped from "./policy.generated.json" with { type: "json" };

export const PACK = shipped.pack;
export type EntityType = keyof typeof shipped.entity_types;
export type BusinessType = keyof typeof shipped.business_types;
export const ENTITY_TYPES = shipped.entity_types, BUSINESS_TYPES = shipped.business_types;
export type LimitName = keyof typeof shipped.limits;
/** A limit as it is written. One that is still to be decided has no value, and the caller must say what happens then. */
export function limit(name: LimitName): string {
  const v = shipped.limits[name];
  if (v === null) throw new Error(`${name} is still to be decided.`);
  return v;
}
export const limitUnits = (name: LimitName) => toUnits(limit(name));

export const packFor = (country: string, currency: string) => (country === shipped.applies_to.country && currency === shipped.applies_to.currency ? PACK : null);
interface Coded { code: string; name: string; kind: string; entity: string | string[]; business: string | string[]; status: string; review?: string; owner_only?: boolean; bank?: boolean }
const fits = (scope: string | string[], value: string) => scope === "all" || scope.includes(value);
const CODED = shipped.accounts as Coded[];
/** The accounts one kind of business starts with. */
export const chartFor = (entity: EntityType, business: BusinessType): Account[] => CODED.filter((a) => fits(a.entity, entity) && fits(a.business, business))
  .map((a) => ({ code: a.code, name: a.name, kind: a.kind as Account["kind"], ownerOnly: a.owner_only ?? false, bank: a.bank ?? false }));
const REVIEW = new Map(CODED.filter((a) => a.review).map((a) => [a.code, a.review!]));
export type ReviewKind = keyof typeof shipped.review_kinds;
/** Why this account always needs the accountant, or null. An account we don't know is judged by its kind. */
export const reviewKind = (a: Pick<Account, "code" | "kind">): ReviewKind | null => (REVIEW.get(a.code) ?? (a.kind === "equity" ? "owner" : null)) as ReviewKind | null;
export const reviewReason = (k: ReviewKind) => shipped.review_kinds[k] as [rule: string, say: string];
export const isProposed = (code: string) => CODED.some((a) => a.code === code && a.status === "proposed");

export const CASH = ["1010", "1020", "1025"];
export const SUSPENSE = ["2900", "2910", "2920"];
export const RECEIVABLE = "1100", PAYABLE = "2010", BANK_FEES = "6070", TRANSFERS = "1090", CARDS = "1040";
