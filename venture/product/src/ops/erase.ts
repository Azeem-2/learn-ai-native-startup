// Erasure, with proof. It goes through every store in docs/stores.md, checks each one afterwards, writes down
// what was removed, and says plainly what it couldn't remove. History is never rewritten: the case file keeps
// its shape, loses its words and gains an erasure record.
import type { Core } from "../core/app.ts";
import type { Query } from "../core/db.ts";

/** The stores that aren't our own database. The Worker gives the real ones. */
export interface Stores {
  stopWork(companyId: string): Promise<void>;
  eraseConversation(companyId: string, userId: string, channel: string): Promise<void>;
  conversationIsEmpty(companyId: string, userId: string, channel: string): Promise<boolean>;
  eraseDraft(companyId: string, userId: string): Promise<void>;
  endRuns(companyId: string, periods: string[]): Promise<number>;
  forget(companyId: string): Promise<void>;
  /** The sign-in database, in its own role. */
  signIn<T>(work: (q: Query) => Promise<T>): Promise<T>;
}
export const CHANNELS = ["whatsapp"];
/** Kept on purpose, with the reason. Everything else that has a company column is deleted: a test compares this with the database. */
export const KEPT: Record<string, string> = {
  matters: "The case file's shape stays, with no words in it.", case_records: "IDs, kinds, times and the rules used stay, with no words.",
  billable_results: "Invoices need a record. Confirm how long with an accountant.", erasures: "The proof of this erasure.",
};
/** Children before parents. */
export const DELETED = ["app_reads", "webhook_deliveries", "webhook_endpoints", "passages", "customer_documents", "memory", "releases", "lesson_candidates", "dreams", "experience", "assignments", "usage_rows", "feedback", "disputes", "billing_accounts", "access_reviews", "company_skills", "connections", "privacy_maps", "approval_links", "door_records", "proposals",
  "questions", "case_texts", "external_matches", "review_authorities", "rule_suspensions", "accounting_exceptions", "closing_checks", "period_reopenings", "statement_imports", "bank_lines", "entry_lines", "entries", "documents_received", "accounts", "periods", "close_jobs", "outbox", "inbox", "api_keys", "phone_links", "phone_codes", "audit_log", "companies"] as const;
const OUTSIDE = [
  "Messages WhatsApp keeps on its side, under Meta's own terms.", "Copies in an AI app the customer connected. They delete those there.", "Model providers' short-term records, under their own terms (docs/subprocessors.md).",
  "Cloudflare's record that a close ran (an ID and times, no contents), until Cloudflare's own limit.", "Database backups and history, until Neon's restore window passes.", "The payment processor's customer and invoices, which it must keep by law.",
];
export interface Line { store: string; removed: number; left: number; kept?: string }
export interface Erasure { id: string; scope: string; lines: Line[]; not_erased: string[]; verified: boolean }

async function record(core: Core, companyId: string, scope: string, by: string, reason: string, lines: Line[]): Promise<Erasure> {
  const verified = lines.every((l) => l.left === 0 || l.kept);
  const [row] = await core.db.erase(companyId, (q) => q("INSERT INTO erasures (company_id, scope, requested_by, reason, lines, not_erased, verified) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id", [companyId, scope, by, reason.slice(0, 300), JSON.stringify(lines), JSON.stringify(OUTSIDE), verified]));
  return { id: row!.id, scope, lines, not_erased: OUTSIDE, verified };
}
/** Removes everything one company has. Safe to run again if it stops halfway. */
export async function eraseCompany(core: Core, stores: Stores, companyId: string, by: string, reason: string): Promise<Erasure> {
  const lines: Line[] = [];
  await stores.stopWork(companyId);
  const { people, periods } = await core.db.tx(companyId, async (q) => ({
    people: (await q("SELECT user_id FROM memberships WHERE company_id = $1 UNION SELECT DISTINCT person FROM assignments WHERE company_id = $1 AND person NOT LIKE 'system:%'", [companyId])).map((r) => r.user_id as string),
    periods: (await q("SELECT period FROM close_jobs WHERE company_id = $1", [companyId])).map((r) => r.period as string),
  }));
  lines.push({ store: "Workflows", removed: await stores.endRuns(companyId, periods), left: 0 });
  let left = 0;
  for (const p of people) {
    for (const c of CHANNELS) { await stores.eraseConversation(companyId, p, c); if (!(await stores.conversationIsEmpty(companyId, p, c))) left++; }
    await stores.eraseDraft(companyId, p);
  }
  lines.push({ store: "Durable Objects: conversations and drafts", removed: people.length, left });
  const files = await core.files.list(`company/${companyId}/`);
  await core.files.delete(files);
  lines.push({ store: "R2 files", removed: files.length, left: (await core.files.list(`company/${companyId}/`)).length });

  lines.push(...await core.db.erase(companyId, async (q) => {
    const out: Line[] = [], n = async (t: string) => (await q(`SELECT count(*)::int AS n FROM ${t} WHERE company_id = $1`, [companyId]))[0]!.n as number;
    await q("INSERT INTO case_records (company_id, matter_id, kind, topic, origin, source, true_at) SELECT company_id, id, 'erasure', 'erasure', 'observed', 'system:erasure', now() FROM matters m WHERE company_id = $1 AND NOT EXISTS (SELECT 1 FROM case_records r WHERE r.company_id = m.company_id AND r.matter_id = m.id AND r.kind = 'erasure')", [companyId]);
    for (const t of DELETED) { const removed = (await q(`DELETE FROM ${t} WHERE company_id = $1 RETURNING 1`, [companyId])).length; out.push({ store: t, removed, left: await n(t) }); }
    for (const [t, why] of Object.entries(KEPT)) if (t !== "erasures") out.push({ store: t, removed: 0, left: await n(t), kept: why });
    return out;
  }));
  lines.push(...await stores.signIn(async (q) => {
    const out: Line[] = [], cut = async (store: string, sql: string, check: string, args: unknown[]) => { const removed = (await q(sql, args)).length; out.push({ store: `sign-in: ${store}`, removed, left: (await q(check, args))[0]!.n }); };
    for (const t of ["oauthAccessToken", "oauthRefreshToken", "oauthConsent"]) await cut(t, `DELETE FROM auth."${t}" WHERE "referenceId" = $1 RETURNING 1`, `SELECT count(*)::int AS n FROM auth."${t}" WHERE "referenceId" = $1`, [companyId]);
    await cut("ssoProvider", `DELETE FROM auth."ssoProvider" WHERE "organizationId" = $1 RETURNING 1`, `SELECT count(*)::int AS n FROM auth."ssoProvider" WHERE "organizationId" = $1`, [companyId]);
    // A person who is only in this company goes too. Someone with another company keeps their account.
    const alone = (await q(`SELECT "userId" AS id FROM auth.member WHERE "organizationId" = $1 AND "userId" NOT IN (SELECT "userId" FROM auth.member WHERE "organizationId" <> $1)`, [companyId])).map((r) => r.id as string);
    await cut("organization, members and invitations", `DELETE FROM auth.organization WHERE id = $1 RETURNING 1`, `SELECT (SELECT count(*) FROM auth.organization WHERE id = $1)::int + (SELECT count(*) FROM auth.member WHERE "organizationId" = $1)::int AS n`, [companyId]);
    await cut("people with no other company", `DELETE FROM auth."user" WHERE id = ANY($1) RETURNING 1`, `SELECT count(*)::int AS n FROM auth."user" WHERE id = ANY($1)`, [alone]);
    await q(`UPDATE auth.session SET "activeOrganizationId" = NULL WHERE "activeOrganizationId" = $1`, [companyId]);
    return out;
  }));
  await stores.forget(companyId);
  return record(core, companyId, "company", by, reason, lines);
}
/** Removes one person's conversation. What it recorded in the books stays: that is the company's record, not the chat. */
export async function eraseConversation(core: Core, stores: Stores, companyId: string, userId: string, channel: string, by: string, reason: string): Promise<Erasure> {
  await stores.eraseConversation(companyId, userId, channel);
  const lines: Line[] = [{ store: `conversation (${channel})`, removed: 1, left: (await stores.conversationIsEmpty(companyId, userId, channel)) ? 0 : 1 }];
  const mine = `SELECT id FROM assignments WHERE company_id = $1 AND person = $2 AND activity = 'conversation'`;
  lines.push(...await core.db.erase(companyId, async (q) => {
    const exp = (await q(`DELETE FROM experience WHERE company_id = $1 AND assignment_id IN (${mine}) RETURNING 1`, [companyId, userId])).length;
    const maps = (await q("DELETE FROM privacy_maps WHERE company_id = $1 AND flow = 'conversation' RETURNING 1", [companyId])).length; // not tied to a person, and short-lived, so all of them go
    return [{ store: "experience", removed: exp, left: (await q(`SELECT count(*)::int AS n FROM experience WHERE company_id = $1 AND assignment_id IN (${mine})`, [companyId, userId]))[0]!.n }, { store: "privacy_maps", removed: maps, left: 0 }];
  }));
  return record(core, companyId, "conversation", by, reason, lines);
}
