// The weekly report (step 25), in your terminal. src/ops/weekly.ts works it out, and the founder's brief uses it too.
//   DATABASE_URL=... node reports/weekly.ts [a date in the week, yyyy-mm-dd]
import { openDb } from "../src/core/db.ts";
import { companyWeeks, weekly, weeklyText, weekOf, type CompanyWeeks } from "../src/ops/weekly.ts";

if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL in this terminal first.");
const db = openDb(process.env.DATABASE_URL), ids = (await db.lookup((q) => q<{ id: string }>("SELECT company_ids() AS id"))).map((r) => r.id), all: CompanyWeeks[] = [];
for (const id of ids) all.push(await companyWeeks(db, id));
console.log(weeklyText(weekly(all, weekOf(process.argv[2] ?? new Date()))));
