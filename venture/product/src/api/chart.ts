// The accounts a new company starts with. A draft from Claude: a qualified bookkeeper must confirm it.
import type { Account } from "../dsor/port.ts";

const a = (code: string, name: string, kind: Account["kind"], ownerOnly = false): Account => ({ code, name, kind, ownerOnly });
export const CHART: Account[] = [
  a("1000", "Bank", "asset"), a("1200", "Money owed to us", "asset"), a("2000", "Money we owe", "liability"), a("2200", "Sales tax", "liability"),
  a("3000", "Owner's money in the business", "equity"), a("4000", "Sales", "income"), a("4100", "Refunds to customers", "income"),
  a("5000", "Goods for resale", "expense"), a("6100", "Office supplies", "expense"), a("6200", "Software", "expense"), a("6300", "Rent", "expense"),
  a("6400", "Travel", "expense"), a("6500", "Bank and card fees", "expense"), a("6900", "Payroll", "expense", true),
];
