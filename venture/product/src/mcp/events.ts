// The MCP Events extension, in poll mode: an app asks what is new, and gets it from the same outbox our own
// messages use. It carries IDs, counts and one short sentence, never what a record says.
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { recheck, type Tenant } from "../core/tenant.ts";

export const EVENTS = "io.modelcontextprotocol/events";
export const TYPES: Record<string, { description: string; data(b: Record<string, any>): Record<string, unknown> }> = {
  "close.waiting_for_you": { description: "A monthly close needs people: questions to answer or requests to approve.", data: (b) => ({ period: b.period, questions: b.questions, requests: b.requests, summary: `The close of ${b.period} waits for people: ${b.questions} questions and ${b.requests} requests.` }) },
  "close.ready_to_approve": { description: "Every bank line of a month has an entry, and a reviewer can sign the month off.", data: (b) => ({ period: b.period, request_id: b.request_id, summary: `${b.period} is ready for a reviewer to sign off.` }) },
  "close.report_ready": { description: "A month was closed and its report is ready.", data: (b) => ({ period: b.period, summary: `${b.period} is closed, and its report is ready.` }) },
};
const payload = { type: "object", properties: { period: { type: "string" }, summary: { type: "string" } }, required: ["period", "summary"] };
export const listEvents = () => ({ events: Object.entries(TYPES).map(([name, e]) => ({ name, description: e.description, inputSchema: { type: "object", properties: {}, additionalProperties: false }, payloadSchema: payload, delivery: ["poll"] })) });

export const PollParams = z.looseObject({ name: z.string(), arguments: z.record(z.string(), z.unknown()).optional(), cursor: z.string().max(100).nullish(), maxAgeMs: z.number().int().nonnegative().optional(), maxEvents: z.number().int().positive().optional() });
const CURSOR = /^(\d{4}-\d{2}-\d{2}T[\d:.]{8,15}Z)_([0-9a-f-]{36})$/, NOBODY = "00000000-0000-0000-0000-000000000000";

export async function pollEvents(core: Core, tenant: Tenant, p: z.infer<typeof PollParams>) {
  const t = await recheck(core.db, tenant), type = Object.hasOwn(TYPES, p.name) ? TYPES[p.name]! : null;
  if (!type) throw new AppError("NOT_FOUND", "There is no such event.");
  const at = p.cursor ? CURSOR.exec(p.cursor) : null;
  if (p.cursor && !at) throw new AppError("INVALID_INPUT", "This cursor isn't valid. Start again without one.");
  const most = Math.min(p.maxEvents ?? 50, 100);
  return core.db.tx(t.companyId, async (q) => {
    // A subscriber with no cursor starts from now. The last two seconds are left for the next call, so a change still being saved isn't skipped.
    const micro = `to_char((%s) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
    const [now] = await q<{ at: string }>(`SELECT ${micro.replace("%s", "now() - interval '2 seconds'")} AS at`);
    const from = at?.[1] ?? (p.maxAgeMs !== undefined ? new Date(Date.parse(now!.at) - p.maxAgeMs).toISOString() : now!.at), fromId = at?.[2] ?? NOBODY;
    const rows = await q<{ id: string; body: Record<string, any>; at: string }>(`SELECT id, body, ${micro.replace("%s", "created_at")} AS at FROM outbox
      WHERE company_id = $1 AND topic = $2 AND (created_at, id) > ($3::timestamptz, $4::uuid) AND created_at <= $5::timestamptz ORDER BY created_at, id LIMIT $6`, [t.companyId, p.name, from, fromId, now!.at, most + 1]);
    const events = rows.slice(0, most).map((r) => ({ eventId: r.id, name: p.name, timestamp: r.at, data: type.data(r.body), cursor: `${r.at}_${r.id}` }));
    return { resultType: "complete" as const, events, cursor: events.at(-1)?.cursor ?? p.cursor ?? `${from}_${fromId}`, truncated: false, hasMore: rows.length > most, nextPollMs: rows.length > most ? 0 : 60_000 };
  });
}
