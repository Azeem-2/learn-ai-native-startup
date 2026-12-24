// The governed door: the only way to a customer's books. Every command goes through the steps of the
// DSoR pipeline (specification 1.4.0, section 21) in order. It records each decision before it answers,
// and each intent before it acts. It claims no full conformance.
import type { Db, Query } from "../core/db.ts";
import { AppError, type ErrorCode } from "../core/errors.ts";
import { canonical, sha256 } from "../core/hash.ts";
import { may, type Permission } from "../core/roles.ts";
import { isSystem, principalOf, recheck, systemTenant, type Tenant } from "../core/tenant.ts";
import type { RuleRef, Rules } from "../ksor/rules.ts";
import { OPERATIONS, type OperationName, type Verdict } from "./operations.ts";
import { OutcomeUnknown, PortRefused, type LedgerPort } from "./port.ts";

export type DoorResult =
  | { status: "committed"; proposalId: string; result: Record<string, unknown>; rules: RuleRef[] }
  | { status: "needs_approval"; proposalId: string; reasons: string[]; rules: RuleRef[]; /** Only the accounting partner may say yes. */ partner?: true }
  | { status: "denied"; code: ErrorCode; message: string; proposalId: string | null }
  | { status: "failed" | "rejected" | "expired" | "invalidated"; proposalId: string; message: string }
  | { status: "outcome_unknown"; proposalId: string; message: string };

export interface Proposal {
  id: string; operation: OperationName; payload: unknown; payload_hash: string; principal: string; on_behalf_of: string | null;
  state: string; result: Record<string, unknown> | null; correlation_id: string; created_at: Date; expires_at: Date | null;
}
export interface DoorSettings {
  db: Db; rules: Rules;
  adapters: Record<string, (db: Db) => LedgerPort>;
  /** The stop switch. Says why work is stopped, or null. */
  stopped?(companyId: string): Promise<string | null>;
  approvalHours?: number; // 72 unless a test changes it
}
const UNKNOWN = "We can't tell yet whether this was done. Don't send it again: it is being checked, and this stays open until it is settled.";

// Database faults that pass by themselves: a lost connection, a clash between two writers, too few resources, a restart.
const PASSING = /^(08|40|53|57|58)|^55P03$/;
const ADDS_ONLY: ReadonlySet<string> = new Set(["import_bank_lines", "attach_document"]); // sending these again can't add anything twice
export class Door {
  private readonly s: DoorSettings;
  constructor(settings: DoorSettings) { this.s = settings; }

  private async company(t: Tenant): Promise<{ port: LedgerPort; currency: string }> {
    const [c] = await this.s.db.tx(t.companyId, (q) => q("SELECT ledger_adapter, currency FROM companies WHERE company_id = $1", [t.companyId]));
    const adapter = c && this.s.adapters[c.ledger_adapter];
    if (!adapter) throw new AppError("UNAVAILABLE", "This company's books aren't connected.");
    return { port: adapter(this.s.db), currency: c.currency };
  }
  private record(q: Query, t: Tenant, kind: string, proposalId: string | null, body: object, actor = principalOf(t)) {
    return q("INSERT INTO door_records (company_id, proposal_id, kind, actor, body, correlation_id) VALUES ($1,$2,$3,$4,$5,$6)",
      [t.companyId, proposalId, kind, actor, JSON.stringify({ ...body, on_behalf_of: t.agent ? t.userId : null, door: t.door }), t.correlationId]);
  }

  /** Reads go through identity, current authority and permission, and say where and when the data was read. */
  async read<T>(tenant: Tenant, permission: Permission, work: (port: LedgerPort, t: Tenant) => Promise<T>): Promise<{ data: T; observed_at: string; source: string }> {
    const t = await recheck(this.s.db, tenant);
    if (!may(t, permission)) throw new AppError("FORBIDDEN", `A ${t.role} can't do this. Ask the company's owner.`);
    const { port } = await this.company(t);
    return { data: await work(port, t), observed_at: new Date().toISOString(), source: port.name };
  }

  async command(tenant: Tenant, operation: OperationName, rawInput: unknown, key: string): Promise<DoorResult> {
    const { db } = this.s, op = OPERATIONS[operation];
    const refuse = async (code: ErrorCode, message: string): Promise<DoorResult> => {
      await db.tx(tenant.companyId, (q) => this.record(q, tenant, "decision", null, { operation, outcome: "DENY", code, reasons: [message] }));
      return { status: "denied", code, message, proposalId: null };
    };
    // 1 to 3: identity and company came with the tenant. Its authority is read again now, not remembered.
    let t: Tenant;
    try { t = await recheck(db, tenant); } catch (e) { if (e instanceof AppError) return refuse(e.code, e.message); throw e; }
    const stopped = await this.s.stopped?.(t.companyId); // 4
    if (stopped) return refuse("STOPPED", stopped);
    if (!may(t, op.permission)) return refuse("FORBIDDEN", `A ${t.role} can't do this. Ask the company's owner.`); // 5
    const parsed = op.input.safeParse(rawInput); // 6
    if (!parsed.success) return refuse("INVALID_INPUT", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" "));
    if (!/^[\w:.-]{8,200}$/.test(key)) return refuse("INVALID_INPUT", "An idempotency key of 8 to 200 characters is required.");
    const input = parsed.data, payload = JSON.stringify(input), hash = await sha256(`${operation}\n${canonical(input)}`);

    // 7 and 8: claim the key and create the proposal in one insert. A repeat gets the first one's status.
    const claim = await db.tx(t.companyId, async (q) => {
      const [made] = await q<{ id: string }>(`INSERT INTO proposals (company_id, operation, payload, payload_hash, principal, on_behalf_of, idempotency_key, resource, state, correlation_id, expires_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'CLAIMED',$9, now() + make_interval(hours => $10)) ON CONFLICT DO NOTHING RETURNING id`,
        [t.companyId, operation, payload, hash, principalOf(t), t.agent ? t.userId : null, key, op.resource(input as never), t.correlationId, this.s.approvalHours ?? 72]);
      if (made) return { made: made.id };
      const [same] = await q<Proposal>("SELECT * FROM proposals WHERE company_id = $1 AND principal = $2 AND operation = $3 AND idempotency_key = $4", [t.companyId, principalOf(t), operation, key]);
      if (same) return { same };
      const [holding] = await q<Proposal>("SELECT * FROM proposals WHERE company_id = $1 AND operation = $2 AND resource = $3 AND state IN ('CLAIMED','PENDING_APPROVAL','APPROVED','EXECUTING','OUTCOME_UNKNOWN')", [t.companyId, operation, op.resource(input as never)]);
      return { holding };
    });
    if (claim.same) {
      if (claim.same.payload_hash !== hash) return refuse("IDEMPOTENCY_CONFLICT", "This key was already used for something different. Use a new key for new work.");
      if (claim.same.state === "FAILED" && (claim.same.result as { retry?: boolean } | null)?.retry) {
        // Nothing was changed, and only because of a passing fault. The same request may run again, judged afresh.
        const again = await db.tx(t.companyId, (q) => q("UPDATE proposals SET state = 'CLAIMED', result = NULL, expires_at = now() + make_interval(hours => $3) WHERE company_id = $1 AND id = $2 AND state = 'FAILED' RETURNING id", [t.companyId, claim.same!.id, this.s.approvalHours ?? 72]))
          .catch((e: { code?: string }) => { if (e.code === "23505") return []; throw e; }); // something else now holds the same bank line or month
        if (!again.length) return this.status(t, claim.same.id);
      } else if (claim.same.state !== "CLAIMED") return this.status(t, claim.same.id);
    } else if (!claim.made) return refuse("CONFLICT", claim.holding ? `Another request for the same thing is in progress (${claim.holding.id}).` : "Another request for the same thing just finished. Try again.");
    const id = claim.made ?? claim.same!.id;

    const { port, currency } = await this.company(t);
    const verdict: Verdict = await op.judge(input as never, { t, port, rules: this.s.rules.for(t), currency, q: (w) => db.tx(t.companyId, w) }); // 9 and 10
    const next = { ALLOW: "EXECUTING", REQUIRE_APPROVAL: "PENDING_APPROVAL", DENY: "DENIED" }[verdict.outcome];
    const won = await db.tx(t.companyId, async (q) => { // 11 and 13: the decision, and the intent when we go on, before any side effect
      const moved = await q("UPDATE proposals SET state = $3, result = $4 WHERE company_id = $1 AND id = $2 AND state = 'CLAIMED' RETURNING id", [t.companyId, id, next, JSON.stringify({ reasons: verdict.reasons, rules: verdict.rules, ...(verdict.partner ? { partner: true } : {}) })]);
      if (!moved.length) return false;
      await this.record(q, t, "decision", id, { operation, outcome: verdict.outcome, reasons: verdict.reasons, rules: verdict.rules, payload_hash: hash });
      if (verdict.outcome === "ALLOW") await this.record(q, t, "intent", id, { operation, payload_hash: hash, idempotency_key: key, adapter: port.name });
      return true;
    });
    if (!won || verdict.outcome !== "ALLOW") return this.status(t, id); // 12
    return this.execute(t, port, id, operation, input, verdict.rules);
  }

  /** 14 to 17. The proposal's own ID is the key the books see, so one proposal can change them at most once. */
  private async execute(t: Tenant, port: LedgerPort, id: string, operation: OperationName, input: unknown, rules: RuleRef[]): Promise<DoorResult> {
    const finish = async (q: Query, result: Record<string, unknown>) => {
      if (await this.finalize(q, t, id, operation, "COMMITTED", { ...result, rules }, principalOf(t))) return;
      // Someone ended this request while it ran. In our own books the throw undoes the change. An outside one needs a person.
      if (port.sharesOurTransaction) throw new OutcomeUnknown("This request was ended while it ran.");
      console.error(JSON.stringify({ alert: "committed_after_end", companyId: t.companyId, proposalId: id }));
    };
    try {
      const run = OPERATIONS[operation].run as (p: LedgerPort, t: Tenant, k: string, i: unknown, a?: (q: Query, r: any) => Promise<void>) => Promise<Record<string, unknown>>;
      if (port.sharesOurTransaction) await run(port, t, id, input, finish);
      else { const result = await run(port, t, id, input); await this.s.db.tx(t.companyId, (q) => finish(q, result)); }
    } catch (error) {
      const certain = error instanceof PortRefused;
      // Our own database rolls back as a whole, so a plain error there means nothing changed. An outside system gives no such promise.
      const state = certain || (port.sharesOurTransaction && !(error instanceof OutcomeUnknown) && (error as { code?: string }).code) ? "FAILED" : "OUTCOME_UNKNOWN";
      // A passing fault may be tried again. So may an import that was refused: it only ever adds lines that aren't there.
      const retry = state === "FAILED" && (certain ? operation === "import_bank_lines" : PASSING.test((error as { code?: string }).code ?? ""));
      await this.s.db.tx(t.companyId, (q) => this.finalize(q, t, id, operation, state, { message: certain ? error.message : state === "FAILED" ? "The books refused this change." : UNKNOWN, ...(retry ? { retry } : {}) }, principalOf(t)));
    }
    return this.status(t, id);
  }
  private async finalize(q: Query, t: Tenant, id: string, operation: string, state: "COMMITTED" | "FAILED" | "OUTCOME_UNKNOWN", body: object, actor: string): Promise<boolean> {
    const moved = await q("UPDATE proposals SET state = $3, result = $4 WHERE company_id = $1 AND id = $2 AND state IN ('EXECUTING','OUTCOME_UNKNOWN') RETURNING id", [t.companyId, id, state, JSON.stringify(body)]);
    if (!moved.length) return false;
    await this.record(q, t, "outcome", id, { operation, outcome: state, ...body }, actor);
    const topic = state === "COMMITTED" ? `${operation}.committed` : `${operation}.${state.toLowerCase()}`; // an unknown outcome raises an alert through the same outbox
    await q("INSERT INTO outbox (company_id, topic, body, correlation_id) VALUES ($1,$2,$3,$4)", [t.companyId, topic, JSON.stringify({ proposalId: id, ...body }), t.correlationId]);
    return true;
  }

  async proposal(t: Tenant, id: string): Promise<Proposal> {
    const [p] = /^[0-9a-f-]{36}$/.test(id) ? await this.s.db.tx(t.companyId, (q) => q<Proposal>("SELECT * FROM proposals WHERE company_id = $1 AND id = $2", [t.companyId, id])) : [];
    if (!p) throw new AppError("NOT_FOUND", "There is no such request in this company.");
    return p;
  }
  async status(t: Tenant, id: string): Promise<DoorResult> {
    let p = await this.proposal(t, id);
    if (p.state === "PENDING_APPROVAL" && p.expires_at && p.expires_at < new Date()) p = await this.settle(t, p, "EXPIRED", "Nobody approved this in time. Nothing was changed.", "system:clock");
    if (p.state === "EXECUTING") return { status: "outcome_unknown", proposalId: id, message: UNKNOWN };
    const r = (p.result ?? {}) as { reasons?: string[]; rules?: RuleRef[]; message?: string; partner?: boolean };
    switch (p.state) {
      case "COMMITTED": { const { rules = [], ...result } = r; return { status: "committed", proposalId: id, result, rules }; }
      case "PENDING_APPROVAL": case "APPROVED": return { status: "needs_approval", proposalId: id, reasons: r.reasons ?? [], rules: r.rules ?? [], ...(r.partner ? { partner: true as const } : {}) };
      case "DENIED": return { status: "denied", code: "CONFLICT", message: (r.reasons ?? []).join(" "), proposalId: id };
      case "REJECTED": case "EXPIRED": case "INVALIDATED": case "FAILED": return { status: p.state.toLowerCase() as "failed", proposalId: id, message: r.message ?? "" };
      default: return { status: "outcome_unknown", proposalId: id, message: UNKNOWN };
    }
  }
  private async settle(t: Tenant, p: Proposal, state: "REJECTED" | "EXPIRED" | "INVALIDATED", message: string, actor: string): Promise<Proposal> {
    await this.s.db.tx(t.companyId, async (q) => {
      const moved = await q("UPDATE proposals SET state = $3, result = $4 WHERE company_id = $1 AND id = $2 AND state IN ('PENDING_APPROVAL','APPROVED') RETURNING id", [t.companyId, p.id, state, JSON.stringify({ message })]);
      if (!moved.length) return;
      await this.record(q, t, "outcome", p.id, { operation: p.operation, outcome: state, message }, actor);
      await q("INSERT INTO outbox (company_id, topic, body, correlation_id) VALUES ($1,$2,$3,$4)", [t.companyId, `${p.operation}.${state.toLowerCase()}`, JSON.stringify({ proposalId: p.id, message }), p.correlation_id]);
    });
    return this.proposal(t, p.id);
  }

  /** A person's answer. The tenant must come from that person's own sign-in, never from an agent or a chat reply. */
  async answer(tenant: Tenant, id: string, decision: "approve" | "reject", reason = ""): Promise<DoorResult> {
    const t = await recheck(this.s.db, tenant);
    if (t.agent || isSystem(t) || (!may(t, "approve") && !(t.pack && decision === "reject"))) throw new AppError("FORBIDDEN", t.pack ? "Only the accountant, with a written authority, can approve this." : "Only a signed-in reviewer or owner can approve this.");
    const status = await this.status(t, id); // also expires it when it is late
    if (status.status !== "needs_approval") return status;
    const p = await this.proposal(t, id);
    // Yours too when an AI app, a chat or an API key asked for you. You may always take your own request back.
    if (decision === "approve" && (p.principal === principalOf(t) || p.on_behalf_of === t.userId)) throw new AppError("FORBIDDEN", "You asked for this yourself, so someone else must approve it.");
    if (!may(t, "approve") && p.principal !== principalOf(t) && p.on_behalf_of !== t.userId) throw new AppError("FORBIDDEN", "Only the accountant can answer this."); // the owner may still take their own request back
    if (decision === "approve" && t.authority) {
      if (status.partner && t.authority.kind !== "partner") throw new AppError("FORBIDDEN", "This one needs the accounting partner. An alternate can't approve it.");
      if (p.operation === "close_period" && !t.authority.mayLock) throw new AppError("FORBIDDEN", "Your written authority doesn't include closing a month.");
    }
    if (decision === "approve" && p.operation === "post_entry" && (await this.choseTheAccount(t, p))) throw new AppError("FORBIDDEN", "You chose the account by answering the question, so someone else must approve this.");
    if (decision === "reject") { await this.settle(t, p, "REJECTED", reason.trim().slice(0, 500) || "The reviewer rejected this.", principalOf(t)); return this.status(t, id); }

    const stopped = await this.s.stopped?.(t.companyId);
    if (stopped) throw new AppError("STOPPED", stopped);
    // Check everything again on the state as it is now: the asker's rights, the rules and the payload itself.
    const op = OPERATIONS[p.operation], invalid = async (why: string) => { await this.settle(t, p, "INVALIDATED", why, principalOf(t)); return this.status(t, id); };
    const asker = await (p.principal.startsWith("system:") ? systemTenant(this.s.db, t.companyId, p.principal.slice(7), p.correlation_id)
      : recheck(this.s.db, { ...t, userId: p.on_behalf_of ?? p.principal.slice(5), agent: p.on_behalf_of ? p.principal.slice(6) : null, correlationId: p.correlation_id })).catch(() => null);
    if (!asker || !may(asker, op.permission)) return invalid("The person who asked for this no longer has the right to. Nothing was changed.");
    const input = op.input.parse(p.payload);
    if ((await sha256(`${p.operation}\n${canonical(input)}`)) !== p.payload_hash) return invalid("The request was changed after it was made. Nothing was changed.");
    const { port, currency } = await this.company(t);
    const before = p.result as unknown as { reasons: string[] };
    const now = await op.judge(input as never, { t: asker, port, rules: this.s.rules.for(t), currency, q: (w) => this.s.db.tx(t.companyId, w) });
    const fresh = now.reasons.filter((r) => !before.reasons.includes(r));
    if (now.outcome === "DENY" || fresh.length) return invalid(`Things changed since this was asked for. Nothing was done. ${fresh.join(" ")}`.trim());

    const won = await this.s.db.tx(t.companyId, async (q) => {
      const moved = await q("UPDATE proposals SET state = 'EXECUTING' WHERE company_id = $1 AND id = $2 AND state = 'PENDING_APPROVAL' RETURNING id", [t.companyId, id]);
      if (!moved.length) return false;
      await this.record(q, t, "approval", id, { operation: p.operation, approved_by: t.userId, payload_hash: p.payload_hash, reasons_shown: before.reasons });
      await this.record(q, t, "decision", id, { operation: p.operation, outcome: "ALLOW", reasons: ["Approved by a reviewer."], rules: now.rules, payload_hash: p.payload_hash });
      await this.record(q, t, "intent", id, { operation: p.operation, payload_hash: p.payload_hash, idempotency_key: id, adapter: port.name });
      return true;
    });
    return won ? this.execute(asker, port, id, p.operation, input, now.rules) : this.status(t, id);
  }

  /** True when this person answered the question that gave the entry its account, and another person could approve it.
   *  Where nobody else can, it stays allowed: the company would otherwise be stuck. */
  private async choseTheAccount(t: Tenant, p: Proposal): Promise<boolean> {
    const e = p.payload as { bankLineId?: string | null; lines: { account: string }[] };
    if (!e.bankLineId) return false;
    const asker = p.on_behalf_of ?? (p.principal.startsWith("user:") ? p.principal.slice(5) : "");
    return this.s.db.tx(t.companyId, async (q) => {
      const [chose] = await q("SELECT 1 FROM questions WHERE company_id = $1 AND bank_line_id = $2 AND answered_by = $3 AND suggested_account = ANY($4)", [t.companyId, e.bankLineId, t.userId, e.lines.map((l) => l.account)]);
      if (!chose) return false;
      const others = await q(t.pack
        ? "SELECT 1 FROM memberships m WHERE m.company_id = $1 AND m.user_id <> ALL($2) AND has_authority($1, m.user_id, false, false)"
        : "SELECT 1 FROM memberships m WHERE m.company_id = $1 AND m.user_id <> ALL($2) AND m.role IN ('owner','reviewer')", [t.companyId, [t.userId, asker]]);
      return others.length > 0;
    });
  }

  /** Ends what a caller is still waiting for, when that caller's access is taken away. */
  async withdraw(t: Tenant, principal: string, message: string): Promise<void> {
    const waiting = await this.s.db.tx(t.companyId, (q) => q<Proposal>("SELECT * FROM proposals WHERE company_id = $1 AND principal = $2 AND state IN ('PENDING_APPROVAL','APPROVED')", [t.companyId, principal]));
    for (const p of waiting) await this.settle(t, p, "INVALIDATED", message, principalOf(t));
  }

  /** Settles unknown outcomes by asking the books. Run by a schedule, never by an agent (DSOR-UNK-04). */
  async reconcile(companyId: string, graceMs = 120_000, ended: (payload: unknown) => Promise<void> = async () => {}): Promise<{ settled: number; open: number }> {
    const t = await systemTenant(this.s.db, companyId, "reconciler");
    // A request that stopped before any decision did nothing. It is ended, so it doesn't hold its bank line or month for ever.
    const dropped = await this.s.db.tx(companyId, async (q) => {
      const died = await q<Proposal>("UPDATE proposals SET state = 'FAILED', result = $3 WHERE company_id = $1 AND state = 'CLAIMED' AND created_at <= now() - make_interval(secs => $2) RETURNING *", [companyId, (graceMs * 5) / 1000, JSON.stringify({ message: "It stopped before anything was decided. Nothing was changed.", retry: true })]);
      for (const p of died) await this.record(q, t, "outcome", p.id, { operation: p.operation, outcome: "FAILED", message: "It stopped before anything was decided." }, "system:reconciler");
      return died;
    });
    for (const p of dropped) await ended(p.payload);
    // A request nobody answered in time is ended here too, or it holds its bank line and month until someone happens to open it.
    const late = await this.s.db.tx(companyId, (q) => q<Proposal>("SELECT * FROM proposals WHERE company_id = $1 AND state = 'PENDING_APPROVAL' AND expires_at < now()", [companyId]));
    for (const p of late) { await this.status(t, p.id); await ended(p.payload); }
    const stuck = await this.s.db.tx(companyId, (q) => q<Proposal>(`SELECT * FROM proposals p WHERE company_id = $1 AND state IN ('EXECUTING','OUTCOME_UNKNOWN')
      AND coalesce((SELECT max(recorded_at) FROM door_records r WHERE r.company_id = p.company_id AND r.proposal_id = p.id AND r.kind = 'intent'), created_at) <= now() - make_interval(secs => $2)`, [companyId, graceMs / 1000]));
    const { port } = await this.company(t);
    let settled = 0;
    for (const p of stuck) {
      let found: Record<string, unknown> | null;
      try { found = await port.findByKey(t, p.id); } catch { continue; } // still unknown, and still open
      await this.s.db.tx(companyId, async (q) => {
        await this.record(q, t, "reconciliation", p.id, { operation: p.operation, evidence: { adapter: port.name, looked_up: p.id, found } });
        await this.finalize(q, t, p.id, p.operation, found ? "COMMITTED" : "FAILED", found ?? { message: "We checked, and nothing was changed.", ...(ADDS_ONLY.has(p.operation) ? { retry: true } : {}) }, "system:reconciler");
      });
      settled++;
      await ended(p.payload);
    }
    return { settled, open: stuck.length - settled };
  }
}
