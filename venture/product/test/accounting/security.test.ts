// The twenty security and system checks of the accounting brief, for companies with the accountant's rule pack.
// Each has a number, S01 to S20. Most also have older tests for every company, in test/node and test/cross-tenant.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { grantAuthority } from "../../src/accounting/authority.ts";
import { accountsView, checkControl, openException, settleException } from "../../src/accounting/package.ts";
import { settlement, spread } from "../../src/accounting/sums.ts";
import { answerRequest } from "../../src/core/approvals.ts";
import { add } from "../../src/core/money.ts";
import { asAgent } from "../../src/core/tenant.ts";
import { AppError } from "../../src/core/errors.ts";
import { importBankFile } from "../../src/platform/bank-file.ts";
import { Rules, RuleSet } from "../../src/ksor/rules.ts";
import { runTool, TOOLS } from "../../src/tools/index.ts";
import { keepReceipt } from "../../src/tools/receipts.ts";
import { addPerson, admin, agree, booked, closeByHand, db, ifAdmitted, makePkShop, paper, put, says, testCore, type Case } from "../support/pack.ts";

const flour = (amount = "4250.00", over: Partial<Case> = {}): Case => ({ date: "2026-03-10", who: "Metro Flour", memo: "Flour", lines: [["5015", amount], ["1030", `-${amount}`]], ...over });
const entries = async (id: string) => (await admin("SELECT count(*)::int AS n FROM entries WHERE company_id = $1", [id]))[0]!.n as number;
const csv = (text: string) => ({ text, dates: "yyyy-mm-dd" as const });
const idOf = (r: object) => (r as { proposalId: string }).proposalId;

describe("the twenty security and system checks", () => {
  it("S01 R35 stopped: cross-tenant data access. One shop's accountant sees and changes nothing of another's", async () => {
    const [a, b] = [await makePkShop(), await makePkShop()], { core } = testCore(), mine = await booked(core, a, flour("4250.00", { memo: "Secret recipe flour" }));
    await openException(core, await a.as("reviewer"), { period: "2026-03", rule: "R31", what: "Secret open point" });
    const [x] = (await accountsView(core, await a.as("reviewer"), "2026-03")).reports.exceptions, theirs = await accountsView(core, await b.as("reviewer"), "2026-03");
    expect(JSON.stringify(theirs)).not.toContain("Secret");
    await expect(settleException(core, await b.as("reviewer"), { id: x!.id, resolution: "closed by a stranger", evidence_ref: "none here" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    const r = await put(core, a, flour("900.00"));
    await expect(answerRequest(core, await b.as("reviewer"), idOf(r), "approve")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await core.door.command(await b.as("owner"), "match_bank_line", { bankLineId: crypto.randomUUID(), entryId: mine }, "stranger-match-1")).status).toBe("denied");
    expect(await db.tx(b.id, (q) => q("SELECT 1 FROM review_authorities WHERE company_id = $1", [a.id]))).toEqual([]); // the database itself hides it
    await expect(grantAuthority(db, b.id, "operator:test", { user_id: a.partner, kind: "partner", may_lock: true, valid_until: null, evidence_ref: "a letter" })).rejects.toThrow("reviewer role");
  });
  it("S02 R33 stopped: unauthorized journal approval. Neither the owner nor an AI can, and the books stay as they were", async () => {
    const shop = await makePkShop(), { core } = testCore(), r = await put(core, shop, flour());
    for (const t of [await shop.as("owner"), asAgent(await shop.as("reviewer"), "claude"), asAgent(await shop.as("owner"), "claude")]) await expect(answerRequest(core, t, idOf(r), "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await entries(shop.id)).toBe(0);
    expect((await agree(core, shop, r)).status).toBe("committed");
  });
  it("S03 unauthorized rule approval: no tool approves a rule, and the shipped rules hold only what the expert admitted", () => {
    expect(TOOLS.map((t) => t.name as string).filter((n) => /rule|ksor|policy/i.test(n) && /approve|admit|write|update|add|change/i.test(n))).toEqual([]);
    const shipped = JSON.parse(readFileSync(new URL("../../src/ksor/rules.generated.json", import.meta.url), "utf8"));
    expect(shipped).toMatchObject({ synthetic: false, documents: [] });
    const drafts = new URL("../../../ksor/knowledge/rules/", import.meta.url), files = readdirSync(drafts).filter((f) => /^r\d\d-/.test(f));
    expect(files).toHaveLength(44);
    for (const f of files) { const text = readFileSync(new URL(f, drafts), "utf8"); expect([f, /^status: draft$/m.test(text), /approved_by|approved_at|^approved:/m.test(text)]).toEqual([f, true, false]); }
  });
  it("S04 R18 stopped: attempted closed-period modification. An entry that was waiting when the month closed can't get in", async () => {
    const shop = await makePkShop(), { core } = testCore(), r = await put(core, shop, flour());
    await closeByHand(shop, "2026-03");
    expect((await answerRequest(core, await shop.as("reviewer"), idOf(r), "approve")).status).toBe("invalidated");
    expect(await entries(shop.id)).toBe(0);
  });
  it("S05 concurrent accounting changes: two people say yes at once, and it is booked once", async () => {
    const shop = await makePkShop(), { core } = testCore(), other = await addPerson(shop);
    await grantAuthority(db, shop.id, "operator:test", { user_id: other, kind: "partner", may_lock: true, valid_until: null, evidence_ref: "letter 9" });
    const r = await put(core, shop, flour()), [x, y] = await Promise.all([answerRequest(core, await shop.as("reviewer"), idOf(r), "approve"), answerRequest(core, await shop.asUser(other), idOf(r), "approve")]);
    expect([x.status, y.status]).toContain("committed");
    expect(await entries(shop.id)).toBe(1);
  });
  it("S06 R39 stopped: duplicate import race. The same statement twice at the same moment adds its lines once", async () => {
    const shop = await makePkShop(), { core } = testCore(), t = await shop.as("owner"), file = csv("Date,Description,Amount\n2026-03-10,METRO FLOUR,-4250.00\n2026-03-11,X SHOP,-10.00\n");
    await Promise.allSettled([importBankFile(core, t, file), importBankFile(core, t, file)]);
    await importBankFile(core, t, file); // and again after it
    expect((await admin("SELECT (SELECT count(*)::int FROM bank_lines WHERE company_id = $1) AS lines, (SELECT count(*)::int FROM statement_imports WHERE company_id = $1) AS files", [shop.id]))[0]).toEqual({ lines: 2, files: 1 });
  });
  it("S07 repeated tool invocation: the same call again gives the same request, and other words under its key are refused", async () => {
    const shop = await makePkShop(), { core } = testCore(), t = await shop.as("owner"), entry = { date: "2026-03-10", memo: "Flour", counterparty: "Metro Flour", documentId: await paper(core, shop, "one"), lines: [{ account: "5015", amount: "10.00", currency: "PKR" }, { account: "1030", amount: "-10.00", currency: "PKR" }] };
    const [a, b] = [await core.door.command(t, "post_entry", entry, "same-key-1"), await core.door.command(t, "post_entry", entry, "same-key-1")];
    expect(idOf(b)).toBe(idOf(a));
    expect((await core.door.command(t, "post_entry", { ...entry, memo: "Something else" }, "same-key-1")).status).toBe("denied");
    expect((await admin("SELECT count(*)::int AS n FROM proposals WHERE company_id = $1 AND operation = 'post_entry'", [shop.id]))[0]!.n).toBe(1);
  });
  it("S08 R17 stopped: invalid currency. A code that isn't one is refused, and another currency needs a person", async () => {
    const shop = await makePkShop(), { core } = testCore(), at = (cur: string) => put(core, shop, flour("10.00", { lines: [["5015", "10.00", cur], ["1030", "-10.00", cur]] }));
    for (const bad of ["rupees", "PK", "pkr", ""]) expect((await at(bad)).status).toBe("denied");
    expect(says(await at("USD"))).toContain("keeps its books in PKR");
  });
  it("S09 R21 stopped: rounding error. An entry one cent out is refused, and R21 right: a split adds up again", async () => {
    const shop = await makePkShop(), { core } = testCore(), r = await put(core, shop, flour("10.00", { lines: [["5015", "10.01"], ["1030", "-10.00"]] }));
    expect([r.status, says(r)]).toEqual(["denied", expect.stringContaining("don't balance")]);
    expect((await put(core, shop, flour("100.10", { lines: [["5015", "33.37"], ["5015", "33.37"], ["5015", "33.36"], ["1030", "-100.10"]] }))).status).toBe("needs_approval");
    for (const [amount, months] of [["100.00", 3], ["0.01", 12], ["24999.99", 7]] as const) expect(add(spread(amount, months))).toBe(amount);
  });
  it("S10 missing transaction identifier: lines with none are still told apart, and an OFX line with none is refused", async () => {
    const shop = await makePkShop(), { core } = testCore(), t = await shop.as("owner"), two = "Date,Description,Amount\n2026-03-10,TEA STALL,-50.00\n2026-03-10,TEA STALL,-50.00\n";
    expect(await importBankFile(core, t, csv(two))).toMatchObject({ added: 2 }); // two teas on one day are two payments
    expect(await importBankFile(core, t, csv(`${two}2026-03-11,TEA STALL,-50.00\n`))).toMatchObject({ added: 1 });
    await expect(importBankFile(core, t, csv("<OFX><STMTTRN><DTPOSTED>20260310<TRNAMT>-5.00<NAME>X</STMTTRN></OFX>"))).rejects.toThrow("an ID");
  });
  it("S11 conflicting approved rules: two rules that disagree give no answer, and the lowest limit wins", () => {
    const doc = (n: number, policies: object[]) => ({ document: `rules/t${n}.md`, version: String(n).repeat(64), title: "Test", text: "Test", policies });
    const rules = new Rules(RuleSet.parse({ synthetic: true, built_from: "a test", documents: [doc(1, [{ kind: "category", counterparties: ["Metro"], direction: "out", account: "5015" }, { kind: "post_without_review", currency: "PKR", up_to: "10000.00" }]), doc(2, [{ kind: "category", counterparties: ["Metro"], direction: "out", account: "6040" }, { kind: "post_without_review", currency: "PKR", up_to: "500.00" }])] }));
    expect(rules.categoryFor("Metro", "-100.00")).toBeNull();
    expect([rules.withinLimit("500.00", "PKR").allowed, rules.withinLimit("500.01", "PKR").allowed]).toEqual([true, false]);
  });
  it("S12 withdrawn rule execution: a posting that names a rule the expert took back needs a person", async () => {
    const shop = await makePkShop(), rule = { document: "rules/test.md", version: "a".repeat(64) };
    const go = async (rules: Rules) => { const { core } = testCore({ rules }); for (const month of ["01", "02"]) { const r = await put(core, shop, flour("4000.00", { date: `2026-${month}-10` })); if (r.status === "needs_approval") await agree(core, shop, r); } return core; };
    await go(ifAdmitted());
    expect((await put(testCore({ rules: ifAdmitted() }).core, shop, flour("4100.00", { date: "2026-03-11" }), { rule })).status).toBe("committed");
    expect((await put(testCore().core, shop, flour("4200.00", { date: "2026-03-25" }), { rule })).status).not.toBe("committed");
  });
  it("S13 expired approval: a request that ran out of time does nothing", async () => {
    const shop = await makePkShop(), { core } = testCore(), r = await put(core, shop, flour());
    await admin("UPDATE proposals SET expires_at = now() - interval '1 minute' WHERE id = $1", [idOf(r)]);
    expect((await answerRequest(core, await shop.as("reviewer"), idOf(r), "approve")).status).toBe("expired");
    expect(await entries(shop.id)).toBe(0);
  });
  it("S14 R33 stopped: unauthorized alternate partner. Named by nobody, or only for small entries, they can't do the partner's part", async () => {
    const shop = await makePkShop(), { core } = testCore(), [stranger, alternate] = [await addPerson(shop), await addPerson(shop)], r = await put(core, shop, flour("30000.00"));
    await grantAuthority(db, shop.id, "operator:test", { user_id: alternate, kind: "alternate", may_lock: false, valid_until: "2099-12-31", evidence_ref: "letter 10" });
    for (const id of [stranger, alternate]) await expect(answerRequest(core, await shop.asUser(id), idOf(r), "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await agree(core, shop, r)).status).toBe("committed");
  });
  it("S15 R32 stopped: altered approval evidence. A changed request is dropped, and the records can't be rewritten", async () => {
    const shop = await makePkShop(), { core } = testCore(), r = await put(core, shop, flour());
    await admin(`UPDATE proposals SET payload = jsonb_set(payload, '{memo}', '"Something else"') WHERE id = $1`, [idOf(r)]);
    const done = await answerRequest(core, await shop.as("reviewer"), idOf(r), "approve");
    expect([done.status, says(done)]).toEqual(["invalidated", expect.stringContaining("changed after it was made")]);
    await expect(db.tx(shop.id, (q) => q("DELETE FROM door_records WHERE company_id = $1", [shop.id]))).rejects.toThrow(/permission denied/);
    for (const [table, set] of [["door_records", "actor = 'user:someone'"], ["review_authorities", "evidence_ref = 'another letter'"], ["closing_checks", "note = 'changed'"], ["period_reopenings", "reason = 'changed'"], ["statement_imports", "sha256 = repeat('0', 64)"]])
      await expect(db.tx(shop.id, (q) => q(`UPDATE ${table} SET ${set} WHERE company_id = $1`, [shop.id]))).rejects.toThrow(/permission denied/);
  });
  it("S16 corrupted bank statement: nothing of it is added", async () => {
    const shop = await makePkShop(), { core } = testCore(), t = await shop.as("owner");
    for (const bad of ["Date,Description,Amount\n2026-03-10,OK SHOP,-5.00\n2026-13-45,BAD,-5.00\n", "Date,Description,Amount\n2026-03-10,\"NEVER CLOSED,-5.00\n", "Date,Description,Amount\n2026-03-10,A,five\n", "\u0000\u0001\u0002", "Date,Description,Amount\n2026-03-10,A\n"]) await expect(importBankFile(core, t, csv(bad))).rejects.toBeInstanceOf(AppError);
    expect((await admin("SELECT count(*)::int AS n FROM bank_lines WHERE company_id = $1", [shop.id]))[0]!.n).toBe(0);
  });
  it("S17 R24 stopped: incomplete statement. The missing days are named, and the month doesn't close on it", async () => {
    const shop = await makePkShop(), { core } = testCore();
    await importBankFile(core, await shop.as("owner"), { ...csv("Date,Description,Amount\n2026-03-10,METRO FLOUR,-4250.00\n"), from: "2026-03-01", to: "2026-03-15" });
    expect((await accountsView(core, await shop.as("reviewer"), "2026-03")).checklist[1]).toMatchObject({ n: 2, state: "needs_person", detail: expect.stringContaining("2026-03-16 to 2026-03-31") });
    expect((await core.door.command(await shop.as("owner"), "close_period", { period: "2026-03" }, "incomplete-close-1")).status).toBe("denied");
  });
  it("S18 R31 stopped: unreadable receipt. A broken file isn't kept, and a paper nobody can read blocks the close", async () => {
    const shop = await makePkShop(), { core } = testCore(), t = await shop.as("owner"), noise = new Uint8Array(400).fill(7);
    await expect(keepReceipt(core, t, noise)).rejects.toBeInstanceOf(AppError);
    await booked(core, shop, flour());
    await openException(core, await shop.as("reviewer"), { period: "2026-03", rule: "R31", what: "The photo is too dark to read the total", amount: "4250.00" });
    expect((await accountsView(core, t, "2026-03")).checklist.find((c) => c.n === 14)).toMatchObject({ state: "blocked", detail: expect.stringContaining("too dark to read") });
  });
  it("S19 R10 stopped: incorrect merchant settlement totals. The gap is shown, and the check can't be confirmed", async () => {
    const x = { gross: "50000.00", fees: "1250.00", refunds: "0.00", chargebacks: "0.00", taxes: "200.00", received: "48050.00" };
    expect(settlement(x)).toMatchObject({ ok: false, difference: expect.stringMatching(/^-?500\.00$/) });
    const shop = await makePkShop(), { core } = testCore(), t = await shop.as("reviewer");
    await booked(core, shop, { date: "2026-03-10", who: "Card customers", memo: "Card sales", lines: [["1040", "50000.00"], ["4020", "-50000.00"]] });
    const check = (figures: object) => checkControl(core, t, { period: "2026-03", control: 4, state: "confirmed", note: "Compared the settlement", figures });
    await expect(check(x)).rejects.toThrow("500.00 PKR apart");
    expect(await check({ ...x, received: "48550.00" })).toMatchObject({ state: "confirmed" });
  });
  it("S20 R34 stopped: fraud warning disclosure. Staff, the owner and an AI app learn nothing, and the accountant sees it", async () => {
    const shop = await makePkShop(), tc = testCore(), { core } = tc, secret = "The evening till slips look changed";
    await openException(core, await shop.as("reviewer"), { period: "2026-03", rule: "R29", what: secret, confidential: true });
    expect(JSON.stringify(await accountsView(core, await shop.as("reviewer"), "2026-03"))).toContain(secret);
    const seen = [JSON.stringify(await accountsView(core, await shop.as("owner"), "2026-03"))];
    const close = await core.door.command(await shop.as("owner"), "close_period", { period: "2026-03" }, "fraud-close-1");
    seen.push(JSON.stringify(close), JSON.stringify(await admin("SELECT body FROM outbox WHERE company_id = $1", [shop.id])), JSON.stringify(await admin("SELECT detail FROM audit_log WHERE company_id = $1", [shop.id])));
    for (const tool of ["close_status", "show_dashboard", "review_month"].filter((n) => TOOLS.some((t) => t.name === n))) seen.push(JSON.stringify(await tc.use(asAgent(await shop.as("owner"), "ai-app"), tool, { period: "2026-03", ...(tool === "show_dashboard" ? { parts: [{ part: "status_board", query: "close" }, { part: "action_list", query: "waiting_requests" }] } : {}) })));
    for (const text of seen) { expect(text).not.toContain("till slips"); expect(text).not.toMatch(/suspicio|fraud|confidential/i); }
  });
});
describe("the records behind it", () => {
  it("R32 right: one posting leaves the decision, the approval by name, the intent and the outcome", async () => {
    const shop = await makePkShop(), { core } = testCore(), r = await put(core, shop, flour());
    await agree(core, shop, r);
    const kept = await admin("SELECT kind, actor FROM door_records WHERE proposal_id = $1 ORDER BY seq", [idOf(r)]);
    expect([...new Set(kept.map((k) => k.kind))]).toEqual(["decision", "approval", "intent", "outcome"]);
    expect(kept.find((k) => k.kind === "approval")!.actor).toBe(`user:${shop.partner}`);
  });
  it("R35 right: each business reads its own closing checks", async () => {
    const [a, b] = [await makePkShop(), await makePkShop()], { core } = testCore();
    for (const s of [a, b]) await checkControl(core, await s.as("reviewer"), { period: "2026-03", control: 8, state: "confirmed", note: `Looked at shop ${s.id}` });
    for (const [mine, other] of [[a, b], [b, a]] as const) { const text = JSON.stringify(await accountsView(core, await mine.as("owner"), "2026-03")); expect(text).toContain(mine.id); expect(text).not.toContain(other.id); }
  });
  it("an expense told in the owner's own words: with no approved rule it asks first, and with one the till's money leaves the till", async () => {
    const shop = await makePkShop(), t = asAgent(await shop.as("owner"), "bookkeeper"), known = ifAdmitted([{ kind: "category", counterparties: ["Doodh wala"], direction: "out", account: "5012" }]);
    const say = async (core: ReturnType<typeof testCore>["core"], note: string) => ((await runTool("record_expense", { supplier: "Doodh wala", date: "2026-03-05", total: "1800.00", currency: "PKR", note }, { core, t, key: crypto.randomUUID() })).data as { status: string }).status;
    await admin("UPDATE companies SET plan = 'pilot' WHERE company_id = $1", [shop.id]);
    expect(await say(testCore().core, "galla se diye")).toBe("ask");
    expect(await admin("SELECT 1 FROM proposals WHERE company_id = $1", [shop.id])).toEqual([]);
    for (const [note, from] of [["galla se diye", "1010"], ["by bank transfer", "1030"]] as const) {
      expect(await say(testCore({ rules: known }).core, note)).toBe("needs_approval");
      const [p] = await admin("SELECT payload FROM proposals WHERE company_id = $1 ORDER BY created_at DESC LIMIT 1", [shop.id]);
      expect((p!.payload as { lines: object[] }).lines[1]).toMatchObject({ account: from, amount: "-1800.00" });
    }
    expect(await entries(shop.id)).toBe(0);
  });
  it("the benchmark's answers are never read by the product or by an evaluation", () => {
    const at = (dir: URL): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? at(new URL(`${f.name}/`, dir)) : /\.(ts|tsx|json|jsonl|md|ya?ml)$/.test(f.name) ? [readFileSync(new URL(f.name, dir), "utf8")] : []));
    for (const dir of ["../../src/", "../../evals/"]) for (const text of at(new URL(dir, import.meta.url))) expect(text.includes("benchmark/answers")).toBe(false);
  });
});
