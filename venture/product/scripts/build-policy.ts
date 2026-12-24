// Copies the draft limits and the draft chart of accounts from the rule package into the product.
// They can only make the product ask more often. What it may do alone comes from the expert's admitted rules (build-rules.ts).
//   node scripts/build-policy.ts
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PACKAGE = new URL("../../docs/LedgerDesk-Rules-v1.1/", import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, PACKAGE), "utf8"));
export function policy() {
  const t = read("03-thresholds.json"), c = read("04-chart-of-accounts.json");
  return {
    pack: "pk-1.1", version: t.version as string, approved: false, applies_to: t.applies_to as { country: string; currency: string },
    limits: Object.fromEntries(Object.entries(t.thresholds as Record<string, { value: string | null }>).map(([k, v]) => [k, v.value])),
    entity_types: c.entity_types, business_types: c.business_types, review_kinds: c.review_kinds,
    accounts: (c.accounts as Record<string, unknown>[]).map(({ note: _, ...a }) => a),
  };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const p = policy();
  writeFileSync(new URL("../src/accounting/policy.generated.json", import.meta.url), `${JSON.stringify(p, null, 2)}\n`);
  console.log(`${p.accounts.length} accounts and ${Object.keys(p.limits).length} limits, all drafts.`);
}
