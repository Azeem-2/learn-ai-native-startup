// Erases one company everywhere and prints the proof. It can't be undone.
//   node scripts/delete-company.ts --company <id> --confirm <the same id> --reason "Asked for in writing on ..."
import { callOps, option } from "./operator.ts";
const company = option("company");
console.log(JSON.stringify(await callOps(`companies/${encodeURIComponent(company)}/erase`, { confirm: option("confirm"), reason: option("reason") }), null, 2));
