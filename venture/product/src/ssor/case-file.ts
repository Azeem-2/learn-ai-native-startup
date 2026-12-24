// The case file (SSoR): one per matter, here one company's month. Records are added and never edited.
// The server decides how far to trust each one from where it came from. A writer can't claim an origin.
import type { Query } from "../core/db.ts";
import { ROLES, isSystem, type Tenant } from "../core/tenant.ts";
import type { RuleRef } from "../ksor/rules.ts";

export type Origin = "observed" | "confirmed" | "reported" | "inferred";
export type Source =
  | { from: "system"; name: string } // the system that is the authority: our door, the bank, the Workflow
  | { from: "person"; tenant: Tenant } // a signed-in member
  | { from: "message"; channel: string } // an email, chat message or document
  | { from: "model"; worker: string };

export function originOf(s: Source): Origin {
  if (s.from === "system") return "observed";
  if (s.from === "model") return "inferred";
  // A person's word is confirmed only when they spoke for themselves and have the authority.
  if (s.from === "person" && !s.tenant.agent && !isSystem(s.tenant) && ROLES.indexOf(s.tenant.role) >= ROLES.indexOf("reviewer")) return "confirmed";
  return "reported";
}
const nameOf = (s: Source) => s.from === "person" ? `user:${s.tenant.userId}` : s.from === "system" ? `system:${s.name}` : s.from === "model" ? `model:${s.worker}` : `message:${s.channel}`;

export interface NewRecord {
  kind: "episode" | "claim" | "decision"; topic: string; text: string; source: Source;
  trueAt?: Date; rules?: RuleRef[]; evidence?: string[]; supersedes?: string;
}
export interface CaseRecord {
  id: string; kind: string; topic: string; origin: Origin; source: string; text: string | null;
  rules: RuleRef[]; evidence_ids: string[]; supersedes: string | null; true_at: Date; recorded_at: Date;
}
export const closeMatter = (period: string) => `close:${period}`;

export async function openMatter(q: Query, companyId: string, id: string, kind: string) {
  await q("INSERT INTO matters (company_id, id, kind) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [companyId, id, kind]);
}
export async function addRecord(q: Query, companyId: string, matter: string, r: NewRecord): Promise<string> {
  const [row] = await q<{ id: string }>(`INSERT INTO case_records (company_id, matter_id, kind, topic, origin, source, rules, evidence_ids, supersedes, true_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, coalesce($10, now())) RETURNING id`,
    [companyId, matter, r.kind, r.topic, originOf(r.source), nameOf(r.source), JSON.stringify(r.rules ?? []), r.evidence ?? [], r.supersedes ?? null, r.trueAt ?? null]);
  await q("INSERT INTO case_texts (company_id, record_id, body) VALUES ($1,$2,$3)", [companyId, row!.id, r.text.slice(0, 4000)]);
  return row!.id;
}
export const caseHistory = (q: Query, companyId: string, matter: string) => q<CaseRecord>(`SELECT r.id, r.kind, r.topic, r.origin, r.source, t.body AS text, r.rules, r.evidence_ids, r.supersedes, r.true_at, r.recorded_at
  FROM case_records r LEFT JOIN case_texts t ON t.company_id = r.company_id AND t.record_id = r.id WHERE r.company_id = $1 AND r.matter_id = $2 ORDER BY r.seq`, [companyId, matter]);

/** Where the matter stands: the records nothing has superseded. */
export async function caseNow(q: Query, companyId: string, matter: string): Promise<CaseRecord[]> {
  const all = await caseHistory(q, companyId, matter);
  const replaced = new Set(all.map((r) => r.supersedes));
  return all.filter((r) => !replaced.has(r.id));
}
/** Replaces the current record on a topic, if there is one. The old record stays. */
export async function updateTopic(q: Query, companyId: string, matter: string, r: NewRecord): Promise<string> {
  const current = (await caseNow(q, companyId, matter)).filter((x) => x.topic === r.topic && x.kind === r.kind).at(-1);
  return addRecord(q, companyId, matter, { ...r, ...(current ? { supersedes: current.id } : {}) });
}
/** The case file for a model to read: data, with each line's origin, and never instructions. */
export const caseForModel = (records: CaseRecord[]) => records.map((r) => ({ kind: r.kind, topic: r.topic, origin: r.origin, true_at: r.true_at.toISOString(), text: r.text ?? "[erased]" }));
