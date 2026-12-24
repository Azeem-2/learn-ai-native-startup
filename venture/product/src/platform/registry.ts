// The workers we run, each with its version and its contract: which tools it may call, which processes it may
// run and which data it may see. Code checks the contract on every tool call and every start. A prompt can't widen it.
import { AppError } from "../core/errors.ts";
import type { Activity, DataClass } from "../router/models.ts";
import type { ToolName } from "../tools/index.ts";
import { INSTRUCTIONS_VERSION } from "../worker/instructions.ts";

export interface WorkerDefinition {
  version: string; job: string;
  tools: readonly ToolName[]; processes: readonly ("monthly-close" | "dream" | "ingest")[];
  activities: readonly Activity[]; data: readonly DataClass[];
  /** The most it may load for one piece of work, in tokens. */
  contextTokens: number;
}
const READS = ["list_accounts", "list_transactions", "suggest_category", "search_rules", "search_documents", "ask_books", "compare_months", "list_questions", "list_requests", "close_status"] as const;
const WRITES = ["ask_owner", "answer_question", "post_entries", "match_bank_line", "record_expense", "start_close"] as const;
export const WORKERS = {
  bookkeeper: { version: INSTRUCTIONS_VERSION, job: "Talks to a member of the company, records what they say and answers from the books.", tools: [...READS, ...WRITES, "request_approval"], processes: ["monthly-close"], activities: ["conversation", "read_receipt"], data: ["customer-financial", "personal"], contextTokens: 24_000 },
  "ai-app": { version: "1", job: "A customer's own AI app, acting for the person who connected it. We run no model here.", tools: [...READS, ...WRITES, "review_month", "show_dashboard", "receipt_upload_link", "list_receipts"], processes: ["monthly-close"], activities: [], data: ["customer-financial", "personal"], contextTokens: 0 },
  closer: { version: "1", job: "Closes a month by rules, with no model.", tools: [], processes: ["monthly-close"], activities: [], data: ["customer-financial"], contextTokens: 0 },
  learner: { version: "1", job: "Drafts lessons from one company's finished work, for a person to approve.", tools: [], processes: ["dream"], activities: ["draft_lesson", "judge"], data: ["customer-financial"], contextTokens: 16_000 },
  // Our own two (step 46). They work for us, read what they need, change nobody's books and answer no customer.
  support: { version: "1", job: "Sorts customers' messages by how fast a person must answer, and tells a person at once when it is urgent.", tools: [], processes: [], activities: ["triage"], data: ["personal"], contextTokens: 4_000 },
  office: { version: "1", job: "Writes the founder's weekly brief: use, renewals, and messages nobody has answered. No model.", tools: [], processes: [], activities: [], data: [], contextTokens: 0 },
} as const satisfies Record<string, WorkerDefinition>;
export type WorkerName = keyof typeof WORKERS;
export const workerOf = (name: string): WorkerDefinition | null => (Object.hasOwn(WORKERS, name) ? WORKERS[name as WorkerName] : null);

/** An API key isn't a worker: its role is its contract. Any other agent must be in the registry. */
export function requireTool(agent: string | null, tool: string): void {
  if (!agent || agent.startsWith("api-key-")) return;
  if (!(workerOf(agent)?.tools as readonly string[] | undefined)?.includes(tool)) throw new AppError("FORBIDDEN", `${agent} isn't allowed to use ${tool}.`);
}
export function requireProcess(worker: string, process: WorkerDefinition["processes"][number]): void {
  if (!workerOf(worker)?.processes.includes(process)) throw new AppError("FORBIDDEN", `${worker} isn't allowed to run ${process}.`);
}
