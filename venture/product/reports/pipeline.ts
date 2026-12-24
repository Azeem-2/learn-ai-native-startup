// Each week: how far people got, what a customer costs to win, and who is due a reminder.
//   node reports/pipeline.ts [tracker.csv] [what an hour of yours costs, in dollars]
// The tracker holds IDs only. Names and contact details stay outside the repo, and this never sends anything.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export const STAGES = ["contacted", "replied", "talked", "pilot", "paying"] as const;
const Id = z.string().regex(/^L\d{1,5}$/, "The lead must be an ID such as L12"), label = z.string().regex(/^[a-z][a-z-]{0,30}$/, "Use a short label in small letters");
const Lead = z.object({ lead_id: Id, segment: label, channel: label, furthest: z.enum(STAGES), open: z.enum(["yes", "no"]), messages_sent: z.coerce.number().int().min(0), last_message: z.iso.date(), hours: z.coerce.number().min(0), spend_usd: z.coerce.number().min(0) });
export type Lead = z.infer<typeof Lead>;
const COLUMNS = Object.keys(Lead.shape);

export function readTracker(csv: string): Lead[] {
  const [head, ...rows] = csv.replace(/^﻿/, "").trim().split(/\r?\n/), seen = new Set<string>();
  if (head?.trim() !== COLUMNS.join(",")) throw new Error(`The columns must be ${COLUMNS.join(",")}.`);
  return rows.map((row, n) => {
    const cells = row.split(","), found = Lead.safeParse(Object.fromEntries(COLUMNS.map((c, i) => [c, cells[i]?.trim()])));
    if (!found.success || cells.length !== COLUMNS.length) throw new Error(`Line ${n + 2}: ${found.success ? "wrong number of columns" : found.error.issues[0]!.message}. Never put a name, an email or a phone number here.`);
    if (seen.has(found.data.lead_id)) throw new Error(`Line ${n + 2}: ${found.data.lead_id} is here twice.`);
    seen.add(found.data.lead_id);
    return found.data;
  });
}

export function funnel(leads: Lead[]) {
  const reached = STAGES.map((_, i) => leads.filter((l) => STAGES.indexOf(l.furthest) >= i).length);
  return STAGES.map((stage, i) => ({ stage, leads: reached[i]!, fromPrevious: i && reached[i - 1] ? reached[i]! / reached[i - 1]! : null }));
}
export function winCost(leads: Lead[], hourUsd: number) {
  return [...new Set(leads.map((l) => l.channel))].sort().map((channel) => {
    const own = leads.filter((l) => l.channel === channel), customers = own.filter((l) => l.furthest === "paying").length, spent = own.reduce((sum, l) => sum + l.spend_usd + l.hours * hourUsd, 0);
    return { channel, leads: own.length, customers, spent, perCustomer: customers ? spent / customers : null };
  });
}
/** Three messages at most: the first, one after 3 days, one 6 days later. A person writes to them, or doesn't. */
export function dueForReminder(leads: Lead[], now: Date): Lead[] {
  const wait = [0, 3, 6];
  return leads.filter((l) => l.open === "yes" && l.furthest === "contacted" && l.messages_sent > 0 && l.messages_sent < 3 && now.getTime() - Date.parse(l.last_message) >= wait[l.messages_sent]! * 86_400_000);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const leads = readTracker(readFileSync(process.argv[2] ?? new URL("../../evidence/channel/pipeline.csv", import.meta.url), "utf8")), hour = Number(process.argv[3] ?? 40), percent = (n: number | null) => (n === null ? "" : `${Math.round(n * 100)}%`);
  console.log(`${leads.length} leads. Under about 20, these are stories and not rates.`);
  for (const segment of [...new Set(leads.map((l) => l.segment))].sort()) { console.log(`\nSegment: ${segment}`); console.table(funnel(leads.filter((l) => l.segment === segment)).map((s) => ({ stage: s.stage, leads: s.leads, "from the stage before": percent(s.fromPrevious) }))); }
  console.log(`\nWhat a customer costs to win, with your time at $${hour} an hour`);
  console.table(winCost(leads, hour).map((c) => ({ ...c, spent: c.spent.toFixed(2), perCustomer: c.perCustomer?.toFixed(2) ?? "no customer yet" })));
  const due = dueForReminder(leads, new Date());
  console.log(due.length ? `\nDue a reminder. Read each one, then send it yourself:\n${due.map((l) => `  ${l.lead_id}  ${l.messages_sent === 1 ? "first reminder" : "last message"}`).join("\n")}` : "\nNobody is due a reminder.");
}
