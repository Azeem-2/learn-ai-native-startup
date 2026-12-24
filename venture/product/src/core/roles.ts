// The one table of who may do what. Anything not listed is refused.
// Which role may do each of these (docs/decision-log.md).
import { ROLES, isSystem, type Role, type Tenant } from "./tenant.ts";

export const MAY = {
  list_accounts: "viewer", list_transactions: "viewer", list_bank_lines: "viewer", balances: "viewer", period_state: "viewer",
  list_questions: "viewer", case_file: "viewer", close_report: "viewer", search_rules: "viewer", search_documents: "viewer",
  answer_question: "reviewer", post_entry: "reviewer", match_bank_line: "reviewer", attach_document: "reviewer", start_close: "reviewer", approve: "reviewer",
  close_period: "reviewer", reopen_period: "reviewer", import_bank_lines: "owner", add_document: "owner",
  owner_only_accounts: "owner", accounts_package: "owner", invite: "owner", settings: "owner", export: "owner", audit_log: "owner", api_keys: "owner", webhooks: "owner",
} as const satisfies Record<string, Role>;
export type Permission = keyof typeof MAY;

/** What a schedule, a Workflow or a verified web event may do. Approving is not on the list, so no program can approve. */
const SYSTEM_MAY: ReadonlySet<Permission> = new Set<Permission>([
  "list_accounts", "list_transactions", "list_bank_lines", "balances", "period_state", "list_questions", "case_file", "close_report",
  "post_entry", "match_bank_line", "close_period", "import_bank_lines", "start_close",
]);

export function may(t: Tenant, permission: Permission): boolean {
  if (isSystem(t)) return SYSTEM_MAY.has(permission);
  if (permission === "approve" && t.agent) return false; // an AI Worker never approves
  if (t.pack && permission === "approve") return t.authority !== null; // the accountant's written authority, and never the owner
  if (t.authority && (permission === "owner_only_accounts" || permission === "accounts_package")) return true; // they can't check pay they can't see
  return ROLES.indexOf(t.role) >= ROLES.indexOf(MAY[permission]);
}
