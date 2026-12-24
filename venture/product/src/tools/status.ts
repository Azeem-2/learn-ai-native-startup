// Where one month's close stands, from the books and its case file.
import type { Core } from "../core/app.ts";
import type { Tenant } from "../core/tenant.ts";
import { periodRange } from "../dsor/port.ts";
import { caseForModel, caseNow, closeMatter } from "../ssor/case-file.ts";
import { waitingRequests } from "./requests.ts";

export async function closeStatus(core: Core, tenant: Tenant, period: string) {
  const { data, observed_at } = await core.door.read(tenant, "case_file", async (p, t) => ({ t, closed: await p.isClosed(t, period), unmatched: (await p.listBankLines(t, periodRange(period))).filter((l) => !l.entryId).length }));
  const [open, records] = await core.db.tx(data.t.companyId, async (q) => [await q("SELECT count(*)::int AS n FROM questions WHERE company_id = $1 AND period = $2 AND answer IS NULL", [data.t.companyId, period]), await caseNow(q, data.t.companyId, closeMatter(period))] as const);
  return { period, as_of: observed_at, closed: data.closed, unmatched: data.unmatched, open_questions: open[0]!.n as number, waiting_approvals: (await waitingRequests(core, data.t, period)).length, case_file: caseForModel(records) };
}
