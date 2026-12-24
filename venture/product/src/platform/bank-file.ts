// Brings in a bank statement as a file, for companies with no bank feed. It goes through the door like any other
// change. A file with one bad row adds nothing, and the message says which row. Sending a file again, or one that
// overlaps it, adds only the lines we don't have.
import { z } from "zod";
import type { Core } from "../core/app.ts";
import { AppError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import { add, fromUnits, negate, normal, toUnits } from "../core/money.ts";
import { principalOf, recheck, type Tenant } from "../core/tenant.ts";
import { raise } from "../accounting/exceptions.ts";
import { bankCodes } from "../dsor/port.ts";

const MOST = 5000, AT_ONCE = 500;
const Amount = z.string().max(30).transform((v) => v.replace(/[\s,]/g, "")).refine((v) => /^-?\d+(\.\d{1,2})?$/.test(v), "Write amounts such as 12500.00.");
interface FileLine { sourceId: string; date: string; description: string; amount: string; currency: string; reference: string | null }
interface Statement { lines: FileLine[]; from: string; to: string; opening: string | null; closing: string | null }
export const BankFile = z.object({ text: z.string().min(1).max(1_000_000), dates: z.enum(["yyyy-mm-dd", "dd/mm/yyyy", "mm/dd/yyyy"]),
  /** Whose statement it is, the days it covers and its balances, when the file doesn't say. */
  account: z.string().max(20).optional(), from: z.iso.date().optional(), to: z.iso.date().optional(), opening: Amount.optional(), closing: Amount.optional() });
const bad = (row: number, what: string) => new AppError("INVALID_INPUT", `Row ${row}: ${what} Nothing was added.`);

/** Splits comma or semicolon separated text, with "quoted, parts". */
export function rowsOf(text: string): string[][] {
  const first = text.slice(0, text.search(/[\r\n]|$/)), by = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",", rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const end = () => { row.push(cell.trim()); cell = ""; }, line = () => { end(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; } else if (c === by) end(); else if (c === "\n") line(); else if (c !== "\r") cell += c;
  }
  if (quoted) throw new AppError("INVALID_INPUT", "A quotation mark is never closed. Nothing was added.");
  if (cell || row.length) line();
  return rows;
}
const NAMES: Record<string, RegExp> = { date: /^(transaction |posting |value )?date$/, description: /^(description|details|narrative|memo|payee|name|particulars|remarks)$/, amount: /^amount$/, out: /^(debit|money out|paid out|withdrawals?)$/, in: /^(credit|money in|paid in|deposits?)$/, id: /^(id|transaction id|fitid)$/, reference: /^(reference|ref|ref no\.?|cheque no\.?|chq no\.?|instrument no\.?)$/, balance: /^(balance|running balance|closing balance|available balance)$/, currency: /^(currency|ccy)$/ };
/** "1,234.50" and "-12.50" and "(12.50)". A comma as the decimal sign can be read two ways, so it is refused. */
const money = (v: string, row: number) => {
  const m = /^(\()?([-+])?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\)?$/.exec(v.replace(/\s/g, ""));
  if (!m) throw bad(row, `"${v.slice(0, 30)}" isn't an amount we can read. Use 1234.50, with a dot for the cents.`);
  return `${Boolean(m[1]) !== (m[2] === "-") ? "-" : ""}${m[3]!.replaceAll(",", "")}${m[4] ?? ""}`;
};
/** What the file says, checked against its own balances and days. Nothing is guessed. */
export async function readBankFile(x: z.infer<typeof BankFile>, currency: string): Promise<Statement> {
  if (/^(?:%PDF|PK\u0003\u0004|\u00d0\u00cf|\ufffd{2})/.test(x.text)) throw new AppError("INVALID_INPUT", "We can't read a PDF, an Excel file or a scan. Download it from your bank as CSV or OFX. Nothing was added.");
  const s = /^\ufeff?\s*(?:OFXHEADER|<\?xml|<\?OFX|<OFX>)/i.test(x.text) ? await readOfx(x.text, currency) : await readCsv(x, currency), days = s.lines.map((l) => l.date).sort();
  const total = add(["0", ...s.lines.map((l) => l.amount)]), from = x.from ?? s.from, to = x.to ?? s.to;
  if (from > days[0]! || to < days.at(-1)!) throw new AppError("INVALID_INPUT", `The file has lines outside the days ${from} to ${to}. Nothing was added.`);
  const given = { opening: x.opening ? normal(x.opening) : s.opening, closing: x.closing ? normal(x.closing) : s.closing };
  const opening = given.opening ?? (given.closing === null ? null : add([given.closing, negate(total)])), closing = given.closing ?? (given.opening === null ? null : add([given.opening, total]));
  if (opening !== null && closing !== null && toUnits(add([opening, total])) !== toUnits(closing)) throw new AppError("INVALID_INPUT", `From ${opening}, these lines end at ${add([opening, total])}, and the statement says ${closing}. A line is missing or was changed, or the closing balance should be ${add([opening, total])}. Nothing was added.`);
  return { lines: s.lines, from, to, opening, closing };
}
const unescape = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " })[n]!).trim();
/** OFX, the older kind with no closing tags and the newer one in XML. Only what we use is read. */
async function readOfx(text: string, currency: string): Promise<Statement> {
  const tag = (s: string, name: string) => { const m = new RegExp(`<${name}>([^<\\r\\n]*)`, "i").exec(s); return m ? unescape(m[1]!) : ""; };
  const day = (v: string) => { const m = /^(\d{4})(\d\d)(\d\d)/.exec(v), d = m ? `${m[1]}-${m[2]}-${m[3]}` : ""; return d && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d ? d : ""; };
  const parts = text.split(/<STMTTRN>/i).slice(1).map((p) => p.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]!), cur = tag(text, "CURDEF").toUpperCase();
  if (!parts.length) throw new AppError("INVALID_INPUT", "The file has no lines in it.");
  if (parts.length > MOST) throw new AppError("INVALID_INPUT", `That is more than ${MOST} lines. Split the file.`);
  if (cur && cur !== currency) throw new AppError("INVALID_INPUT", `The file is in ${cur.slice(0, 10)}, and these books are in ${currency}. Nothing was added.`);
  const lines = parts.map((p, i): FileLine => {
    const date = day(tag(p, "DTPOSTED")), id = tag(p, "FITID"), description = [tag(p, "NAME"), tag(p, "MEMO")].filter(Boolean).join(" ").slice(0, 300);
    if (!date || !id || !description) throw bad(i + 1, "it needs a day, an ID and some words.");
    return { sourceId: `id:${id.slice(0, 90)}`, date, description, amount: money(tag(p, "TRNAMT"), i + 1), currency, reference: tag(p, "CHECKNUM").slice(0, 100) || null };
  });
  const days = lines.map((l) => l.date).sort(), last = text.split(/<LEDGERBAL>/i)[1], from = day(tag(text, "DTSTART")) || days[0]!, to = day(tag(text, "DTEND")) || days.at(-1)!;
  const closing = last && day(tag(last, "DTASOF")) === to ? normal(money(tag(last, "BALAMT"), 0)) : null; // a balance of another day says nothing about this file
  return { lines, from: from < days[0]! ? from : days[0]!, to: to > days.at(-1)! ? to : days.at(-1)!, opening: null, closing };
}
async function readCsv(x: z.infer<typeof BankFile>, currency: string): Promise<Statement> {
  const [head, ...rows] = rowsOf(x.text), at = Object.fromEntries(Object.entries(NAMES).map(([k, re]) => [k, (head ?? []).findIndex((h) => re.test(h.toLowerCase()))])) as Record<keyof typeof NAMES, number>;
  if (at.date! < 0 || at.description! < 0 || (at.amount! < 0 && (at.in! < 0 || at.out! < 0))) throw new AppError("INVALID_INPUT", "The first row must name the columns: Date, Description, and Amount (or both Debit and Credit). Nothing was added.");
  if (!rows.length) throw new AppError("INVALID_INPUT", "The file has no lines in it.");
  if (rows.length > MOST) throw new AppError("INVALID_INPUT", `That is more than ${MOST} lines. Split the file.`);
  const seen = new Map<string, number>(), lines: FileLine[] = [], balances: string[] = [];
  for (const [i, r] of rows.entries()) {
    const n = i + 2, cell = (k: string) => (at[k]! >= 0 ? (r[at[k]!] ?? "") : "");
    if (r.length !== head!.length) throw bad(n, `it has ${r.length} columns, and the first row has ${head!.length}.`);
    const p = x.dates === "yyyy-mm-dd" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(cell("date")) : /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(cell("date"));
    const [y, mo, d] = !p ? [] : x.dates === "yyyy-mm-dd" ? [p[1], p[2], p[3]] : x.dates === "dd/mm/yyyy" ? [p[3], p[2], p[1]] : [p[3], p[1], p[2]];
    const date = p ? `${y}-${mo!.padStart(2, "0")}-${d!.padStart(2, "0")}` : "", real = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== date) throw bad(n, `"${cell("date").slice(0, 30)}" isn't a date written as ${x.dates}.`);
    if (!cell("description")) throw bad(n, "it has no description.");
    let amount = "";
    if (at.amount! >= 0) amount = money(cell("amount"), n);
    else { const o = cell("out"), c = cell("in"); if (Boolean(o) === Boolean(c)) throw bad(n, "it needs an amount in one of Debit and Credit, not both."); amount = o ? `-${money(o, n).replace("-", "")}` : money(c, n); }
    if (cell("currency") && cell("currency").toUpperCase() !== currency) throw bad(n, `it is in ${cell("currency").slice(0, 10)}, and these books are in ${currency}.`);
    if (cell("balance")) balances.push(money(cell("balance"), n));
    // With no ID from the bank, a line is known by its day, words and amount, and by which one it is when a day has two alike.
    const same = [date, cell("description"), amount].join("|"), count = (seen.get(same) ?? 0) + 1;
    seen.set(same, count);
    lines.push({ sourceId: cell("id") ? `id:${cell("id").slice(0, 90)}` : `file:${(await sha256(`${same}|${count}`)).slice(0, 40)}`, date, description: cell("description").slice(0, 300), amount, currency, reference: cell("reference").slice(0, 100) || null });
  }
  const days = lines.map((l) => l.date).sort(), s: Statement = { lines, from: days[0]!, to: days.at(-1)!, opening: null, closing: null };
  if (balances.length !== lines.length) return s; // no balance on every line, so there is nothing to check
  // Oldest first or newest first: one of the two has to add up all the way.
  const wrong = (order: number[]) => order.slice(1).find((at, i) => toUnits(balances[order[i]!]!) + toUnits(lines[at]!.amount) !== toUnits(balances[at]!)), up = lines.map((_, i) => i), down = [...up].reverse(), order = wrong(up) === undefined ? up : wrong(down) === undefined ? down : null;
  if (!order) throw bad(wrong(up)! + 2, "the balance doesn't follow from the line before it, so a line is missing or was changed.");
  return { ...s, opening: add([balances[order[0]!]!, negate(lines[order[0]!]!.amount)]), closing: normal(balances[order.at(-1)!]!) };
}
/** What a file would do, before it does it. It changes nothing. */
export async function previewBankFile(core: Core, tenant: Tenant, x: z.infer<typeof BankFile>) {
  const { t, statement: { lines, opening, closing }, account } = await ready(core, tenant, x), ids = lines.map((l) => l.sourceId);
  const [r] = await core.db.tx(t.companyId, (q) => q(`SELECT count(b.source_id)::int AS known, min(l.date) AS first, max(l.date) AS last,
      coalesce(sum(l.amount) FILTER (WHERE l.amount > 0 AND b.source_id IS NULL), 0)::numeric(19,2)::text AS "in", coalesce(-sum(l.amount) FILTER (WHERE l.amount < 0 AND b.source_id IS NULL), 0)::numeric(19,2)::text AS out
    FROM unnest($2::text[], $3::text[], $4::numeric[]) AS l(id, date, amount) LEFT JOIN bank_lines b ON b.company_id = $1 AND b.source_id = l.id`, [t.companyId, ids, lines.map((l) => l.date), lines.map((l) => l.amount)]));
  return { lines: lines.length, new: lines.length - r!.known, already: r!.known as number, from: r!.first as string, to: r!.last as string, money_in: r!.in as string, money_out: r!.out as string, currency: lines[0]!.currency, ...(account ? { opening, closing, account } : {}), sample: lines.slice(0, 5).map(({ date, description, amount }) => ({ date, description, amount })) };
}
async function ready(core: Core, tenant: Tenant, x: z.infer<typeof BankFile>) {
  const t = await recheck(core.db, tenant), [c] = await core.db.tx(t.companyId, (q) => q("SELECT currency, EXISTS (SELECT 1 FROM connections WHERE company_id = $1 AND kind = 'bank-feed') AS feed FROM companies WHERE company_id = $1", [t.companyId]));
  if (c!.feed) throw new AppError("CONFLICT", "Your bank feed already brings these lines in, and a file would add them twice. Disconnect it first if you want to use files.");
  const { data: accounts } = await core.door.read(t, "list_accounts", (p, me) => p.listAccounts(me)), banks = bankCodes(accounts), account = t.pack ? (x.account ?? banks[0] ?? null) : null;
  if (account && !banks.includes(account)) throw new AppError("INVALID_INPUT", `${account} isn't a bank or wallet account of this company.`);
  const statement = await readBankFile(x, c!.currency);
  return { t, account, statement: account ? { ...statement, lines: statement.lines.map((l) => ({ ...l, sourceId: `${account}:${l.sourceId}`, account })) } : statement };
}
export async function importBankFile(core: Core, tenant: Tenant, x: z.infer<typeof BankFile>): Promise<{ lines: number; added: number; unsure?: number; came_before?: string }> {
  const { t, account, statement } = await ready(core, tenant, x), { lines } = statement, sha = await sha256(x.text), key = `${account ? `${account}:` : ""}${sha.slice(0, 40)}`;
  const [before] = account ? await core.db.tx(t.companyId, (q) => q("SELECT imported_at FROM statement_imports WHERE company_id = $1 AND account_code = $2 AND sha256 = $3", [t.companyId, account, sha])) : [];
  if (before) return { lines: lines.length, added: 0, came_before: (before.imported_at as Date).toISOString().slice(0, 10) };
  // The same money on the same day, already here under other words. Both lines stay, and the accountant says which is real.
  const twins = account ? await core.db.tx(t.companyId, (q) => q<{ id: string; old: string; date: string; amount: string }>(`SELECT l.id, b.source_id AS old, l.date, l.amount::text FROM unnest($2::text[], $3::date[], $4::numeric[]) AS l(id, date, amount)
      JOIN bank_lines b ON b.company_id = $1 AND b.account_code = $5 AND b.line_date = l.date AND b.amount = l.amount AND b.source_id <> l.id
    WHERE NOT (b.source_id = ANY($2)) AND NOT EXISTS (SELECT 1 FROM bank_lines x WHERE x.company_id = $1 AND x.source_id = l.id)`, [t.companyId, lines.map((l) => l.sourceId), lines.map((l) => l.date), lines.map((l) => l.amount), account])) : [];
  let added = 0;
  for (let i = 0; i < lines.length; i += AT_ONCE) {
    const r = await core.door.command(t, "import_bank_lines", { lines: lines.slice(i, i + AT_ONCE) }, `bank-file:${key}:${i}`);
    if (r.status !== "committed") throw new AppError("INVALID_INPUT", "message" in r ? r.message : "The lines weren't accepted.");
    added += (r.result as { added: number }).added;
  }
  for (const period of new Set(lines.map((l) => l.date.slice(0, 7)))) await core.wakeClose(t.companyId, period);
  if (!account) return { lines: lines.length, added };
  const unsure = new Map(twins.map((w) => [w.id, w]));
  await core.db.tx(t.companyId, async (q) => {
    for (const w of unsure.values()) await raise(q, t.companyId, principalOf(t), { period: String(w.date).slice(0, 7), kind: "possible_double", rule: "R02", amount: fromUnits(toUnits(w.amount)), what: `A bank line of ${w.date} may be here twice, from two files with different words.`, subject: w.id });
    await q("INSERT INTO statement_imports (company_id, account_code, sha256, lines, added, unsure, first_day, last_day, opening, closing, imported_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING",
      [t.companyId, account, sha, lines.length, added, unsure.size, statement.from, statement.to, statement.opening, statement.closing, principalOf(t)]);
  });
  return { lines: lines.length, added, unsure: unsure.size };
}
