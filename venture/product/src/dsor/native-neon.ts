// The customer's books kept by Ledger Desk itself, in Neon under forced row-level security.
import type { Db, Query } from "../core/db.ts";
import { normal } from "../core/money.ts";
import type { Tenant } from "../core/tenant.ts";
import { PortRefused, type Account, type BankLine, type Entry, type LedgerPort } from "./port.ts";

const explain = (error: unknown): never => {
  const code = (error as { code?: string }).code;
  if (code === "23503") throw new PortRefused("The entry names an account or document this company doesn't have.");
  const closed = /the month \S+ is (?:already )?closed|only the accountant can lock the month \S+|opening the month \S+ again needs an approved reason/.exec((error as Error).message ?? "")?.[0]; // the database's own locks
  if (closed) throw new PortRefused(`${closed[0]!.toUpperCase()}${closed.slice(1)}.`);
  if ((error as Error).message?.includes("does not balance")) throw new PortRefused("The entry's debits and credits don't balance.");
  throw error;
};
async function mustBeOpen(q: Query, t: Tenant, date: string) {
  // Locks the period's row, so an entry and a close can't both win.
  const [row] = await q("SELECT closed_at FROM periods WHERE company_id = $1 AND period = $2 FOR UPDATE", [t.companyId, date.slice(0, 7)]);
  if (row?.closed_at) throw new PortRefused(`The period ${date.slice(0, 7)} is closed.`);
}

const ENTRY = `SELECT e.id, e.entry_date AS date, e.memo, e.counterparty, e.document_id AS "documentId", b.id AS "bankLineId",
          (SELECT json_agg(json_build_object('account', l.account_code, 'amount', l.amount::text, 'currency', l.currency) ORDER BY l.line_no) FROM entry_lines l WHERE l.company_id = e.company_id AND l.entry_id = e.id) AS lines
        FROM entries e LEFT JOIN bank_lines b ON b.company_id = e.company_id AND b.entry_id = e.id`;
const entryOf = (e: Record<string, any>) => ({ ...e, lines: e.lines.map((l: { amount: string }) => ({ ...l, amount: normal(l.amount) })) }) as Entry;
const LINE = `SELECT id, source_id AS "sourceId", line_date AS date, description, amount::text, currency, reference, entry_id AS "entryId", account_code AS account FROM bank_lines`;
const lineOf = (l: Record<string, any>) => ({ ...l, amount: normal(l.amount) }) as BankLine;

export function nativeNeon(db: Db): LedgerPort {
  return {
    name: "native-neon", sharesOurTransaction: true,
    listAccounts: (t) => db.tx(t.companyId, (q) => q<Account>(`SELECT code, name, kind, owner_only AS "ownerOnly", bank FROM accounts WHERE company_id = $1 ORDER BY code`, [t.companyId])),
    listEntries: (t, r) => db.tx(t.companyId, async (q) => (await q(`${ENTRY} WHERE e.company_id = $1 AND e.entry_date BETWEEN $2 AND $3 ORDER BY e.entry_date, e.recorded_at, e.id`, [t.companyId, r.from, r.to])).map(entryOf)),
    listBankLines: (t, r) => db.tx(t.companyId, async (q) => (await q(`${LINE} WHERE company_id = $1 AND line_date BETWEEN $2 AND $3 ORDER BY line_date, source_id`, [t.companyId, r.from, r.to])).map(lineOf)),
    pair: (t, m) => db.tx(t.companyId, async (q) => {
      const [line] = await q(`${LINE} WHERE company_id = $1 AND id = $2`, [t.companyId, m.bankLineId]), [entry] = await q(`${ENTRY} WHERE e.company_id = $1 AND e.id = $2`, [t.companyId, m.entryId]);
      return line && entry ? { line: lineOf(line), entry: entryOf(entry) } : null;
    }),
    balances: (t, r) => db.tx(t.companyId, async (q) =>
      (await q(`SELECT l.account_code AS account, l.currency, sum(l.amount)::text AS amount FROM entry_lines l JOIN entries e ON e.company_id = l.company_id AND e.id = l.entry_id
        WHERE l.company_id = $1 AND e.entry_date BETWEEN $2 AND $3 GROUP BY 1, 2 ORDER BY 1, 2`, [t.companyId, r.from, r.to])).map((b) => ({ ...b, amount: normal(b.amount) }) as never)),
    isClosed: (t, period) => db.tx(t.companyId, async (q) => Boolean((await q("SELECT closed_at FROM periods WHERE company_id = $1 AND period = $2", [t.companyId, period]))[0]?.closed_at)),

    importBankLines: (t, lines, alongside) => db.tx(t.companyId, async (q) => {
      let added = 0;
      const months = new Map<string, string>(); // month -> the day of one new line in it
      for (const l of lines) {
        const n = (await q(`INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency, reference, account_code) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
          ON CONFLICT (company_id, source_id) DO NOTHING RETURNING id`, [t.companyId, l.sourceId, l.date, l.description, l.amount, l.currency, l.reference, l.account ?? null])).length;
        if (n) months.set(l.date.slice(0, 7), l.date);
        added += n;
      }
      // A new line in a closed month is held back, with everything that came with it: the signed books must not fall behind the bank.
      for (const [month, day] of [...months].sort()) {
        await q("INSERT INTO periods (company_id, period) VALUES ($1, $2) ON CONFLICT DO NOTHING", [t.companyId, month]);
        await mustBeOpen(q, t, day);
      }
      await alongside?.(q, { added });
      return { added };
    }),
    postEntry: (t, key, e, alongside) => db.tx(t.companyId, async (q) => {
      const [before] = await q<{ id: string }>("SELECT id FROM entries WHERE company_id = $1 AND idempotency_key = $2", [t.companyId, key]);
      if (before) { await alongside?.(q, { entryId: before.id }); return { entryId: before.id }; }
      await q("INSERT INTO periods (company_id, period) VALUES ($1, $2) ON CONFLICT DO NOTHING", [t.companyId, e.date.slice(0, 7)]);
      await mustBeOpen(q, t, e.date);
      const [row] = await q<{ id: string }>("INSERT INTO entries (company_id, entry_date, memo, counterparty, document_id, idempotency_key) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [t.companyId, e.date, e.memo, e.counterparty, e.documentId, key]);
      for (const [i, l] of e.lines.entries())
        await q("INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) VALUES ($1,$2,$3,$4,$5,$6)", [t.companyId, row!.id, i + 1, l.account, l.amount, l.currency]);
      await q("SET CONSTRAINTS entry_balances IMMEDIATE");
      if (e.bankLineId) {
        const matched = await q("UPDATE bank_lines SET entry_id = $3 WHERE company_id = $1 AND id = $2 AND entry_id IS NULL RETURNING id", [t.companyId, e.bankLineId, row!.id]);
        if (!matched.length) throw new PortRefused("That bank line is already matched, or isn't this company's.");
      }
      await alongside?.(q, { entryId: row!.id });
      return { entryId: row!.id };
    }).catch(explain),
    matchBankLine: (t, key, m, alongside) => db.tx(t.companyId, async (q) => {
      const [line] = await q("SELECT entry_id, match_key, line_date, amount, currency, account_code FROM bank_lines WHERE company_id = $1 AND id = $2 FOR UPDATE", [t.companyId, m.bankLineId]);
      if (!line) throw new PortRefused("That bank line isn't this company's.");
      if (line.entry_id && line.match_key !== key) throw new PortRefused("That bank line is already matched.");
      if (!line.entry_id) {
        await mustBeOpen(q, t, line.line_date);
        const [fits] = await q(`SELECT 1 FROM entry_lines l JOIN accounts a ON a.company_id = l.company_id AND a.code = l.account_code
          WHERE l.company_id = $1 AND l.entry_id = $2 AND a.kind = 'asset' AND l.amount = $3 AND l.currency = $4 AND ($5::text IS NULL OR l.account_code = $5)
          AND NOT EXISTS (SELECT 1 FROM bank_lines b WHERE b.company_id = $1 AND b.entry_id = $2)`, [t.companyId, m.entryId, line.amount, line.currency, line.account_code]);
        if (!fits) throw new PortRefused("That entry doesn't show the same money, or already has a bank line.");
        await q("UPDATE bank_lines SET entry_id = $3, match_key = $4 WHERE company_id = $1 AND id = $2", [t.companyId, m.bankLineId, m.entryId, key]);
      }
      await alongside?.(q, m);
      return m;
    }).catch(explain),
    findByKey: (t, key) => db.tx(t.companyId, async (q) => {
      const [entry] = await q("SELECT id FROM entries WHERE company_id = $1 AND idempotency_key = $2", [t.companyId, key]);
      if (entry) return { entryId: entry.id };
      const [period] = await q("SELECT period FROM periods WHERE company_id = $1 AND close_key = $2", [t.companyId, key]);
      if (period) return { period: period.period };
      const [again] = await q("SELECT period FROM period_reopenings WHERE company_id = $1 AND reopen_key = $2", [t.companyId, key]);
      if (again) return { period: again.period };
      const [match] = await q("SELECT id, entry_id FROM bank_lines WHERE company_id = $1 AND match_key = $2", [t.companyId, key]);
      return match ? { bankLineId: match.id, entryId: match.entry_id } : null;
    }),
    attachDocument: (t, _key, d, alongside) => db.tx(t.companyId, async (q) => {
      const [added] = await q("INSERT INTO documents_received (company_id, object_key, sha256, content_type) VALUES ($1,$2,$3,$4) ON CONFLICT (company_id, sha256) DO NOTHING RETURNING id", [t.companyId, d.objectKey, d.sha256, d.contentType]);
      const [row] = added ? [added] : await q("SELECT id FROM documents_received WHERE company_id = $1 AND sha256 = $2", [t.companyId, d.sha256]);
      const result = { documentId: row!.id as string, seenBefore: !added };
      await alongside?.(q, result);
      return result;
    }),
    closePeriod: (t, key, period, alongside) => db.tx(t.companyId, async (q) => {
      await q("INSERT INTO periods (company_id, period) VALUES ($1, $2) ON CONFLICT DO NOTHING", [t.companyId, period]);
      const [row] = await q("SELECT closed_at, close_key FROM periods WHERE company_id = $1 AND period = $2 FOR UPDATE", [t.companyId, period]);
      if (row!.closed_at && row!.close_key !== key) throw new PortRefused(`The period ${period} is already closed.`);
      if (!row!.closed_at) { // asked again here, under the lock: a line may have arrived since the sign-off was asked for
        const [loose] = await q("SELECT count(*)::int AS n FROM bank_lines WHERE company_id = $1 AND entry_id IS NULL AND to_char(line_date, 'YYYY-MM') = $2", [t.companyId, period]);
        if (loose!.n) throw new PortRefused(`A bank line of ${period} has no entry yet.`);
      }
      if (!row!.closed_at) await q("UPDATE periods SET closed_at = now(), close_key = $3 WHERE company_id = $1 AND period = $2", [t.companyId, period, key]);
      await alongside?.(q, { period });
      return { period };
    }).catch(explain),
    reopenPeriod: (t, key, { period, reason, evidenceRef }, alongside) => db.tx(t.companyId, async (q) => {
      const [done] = await q("SELECT 1 FROM period_reopenings WHERE company_id = $1 AND reopen_key = $2", [t.companyId, key]);
      if (!done) {
        const [row] = await q("SELECT closed_at FROM periods WHERE company_id = $1 AND period = $2 FOR UPDATE", [t.companyId, period]);
        if (!row?.closed_at) throw new PortRefused(`The period ${period} isn't closed.`);
        await q("INSERT INTO period_reopenings (company_id, reopen_key, period, was_closed_at, was_close_key, reason, evidence_ref) SELECT company_id, $3, period, closed_at, close_key, $4, $5 FROM periods WHERE company_id = $1 AND period = $2", [t.companyId, period, key, reason, evidenceRef]);
        await q("UPDATE periods SET closed_at = NULL, close_key = NULL WHERE company_id = $1 AND period = $2", [t.companyId, period]);
      }
      await alongside?.(q, { period });
      return { period };
    }).catch(explain),
  };
}
