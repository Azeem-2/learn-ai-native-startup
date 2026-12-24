// Closing a month, the eighteen checks, opening it again, and what each person may see. Made-up books, the real door.
import { beforeAll, describe, expect, it } from "vitest";
import { accounts } from "../../src/api/accounts-page.ts";
import { grantAuthority } from "../../src/accounting/authority.ts";
import { gaps } from "../../src/accounting/closing.ts";
import { accountsView, checkControl, openException, settleException } from "../../src/accounting/package.ts";
import { answerRequest } from "../../src/core/approvals.ts";
import { asAgent } from "../../src/core/tenant.ts";
import { importBankFile } from "../../src/platform/bank-file.ts";
import { closePass, deliverReport, requestSignOff } from "../../src/workflows/close-steps.ts";
import { addPerson, admin, agree, booked, closeByHand, db, makePkShop, put, says, testCore, type Core, type PkShop } from "../support/pack.ts";

const MONTH = "2026-03", STOCK = { opening: "0.00", purchases: "4250.00", direct: "0.00", closing: "1000.00" };
const statement = (closing: string, opening = "50000.00") => ({ text: `Date,Description,Amount\n2026-03-10,METRO FLOUR,-4250.00\n`, dates: "yyyy-mm-dd" as const, from: "2026-03-01", to: "2026-03-31", opening, closing });
/** One quiet month: the owner's money came in, flour was bought, and the bank shows both. */
async function month(closing?: string, opening?: string) {
  const shop = await makePkShop(), tc = testCore(), { core } = tc;
  await booked(core, shop, { date: "2026-03-01", who: "Owner", memo: "Opening balance", lines: [["1030", "50000.00"], ["3010", "-50000.00"]] });
  await importBankFile(core, await shop.as("owner"), statement(closing ?? "45750.00", opening));
  const [line] = await admin("SELECT id FROM bank_lines WHERE company_id = $1", [shop.id]);
  await agree(core, shop, await put(core, shop, { date: "2026-03-10", who: "Metro Flour", memo: "Flour", lines: [["5015", "4250.00"], ["1030", "-4250.00"]] }, { bankLineId: line!.id }));
  return { shop, core, files: tc.files };
}
type Month = Awaited<ReturnType<typeof month>>;
const CONFIRM: [number, Record<string, string>][] = [[1, {}], [8, {}], [9, {}], [11, STOCK], [12, {}]];
const confirmAll = async ({ shop, core }: Pick<Month, "shop" | "core">, skip: number[] = [], period = MONTH, figures: Record<number, Record<string, string>> = {}) => {
  for (const [control, f] of CONFIRM) if (!skip.includes(control)) await checkControl(core, await shop.as("reviewer"), { period, control, state: "confirmed", note: "Checked with the papers", figures: figures[control] ?? f });
};
const view = async (m: Pick<Month, "shop" | "core">, who: "owner" | "reviewer" = "reviewer") => accountsView(m.core, await m.shop.as(who), MONTH);
const state = (v: Awaited<ReturnType<typeof view>>, n: number) => v.checklist.find((c) => c.n === n)!.state;
const askClose = async (core: Core, shop: PkShop, period = MONTH) => core.door.command(await shop.as("owner"), "close_period", { period }, `ask-close-${crypto.randomUUID()}`);
const close = async (m: Pick<Month, "shop" | "core">) => { await confirmAll(m); const r = await agree(m.core, m.shop, await askClose(m.core, m.shop)); expect(r.status, says(r)).toBe("committed"); };

describe("the checks before a month closes", () => {
  let m: Month;
  beforeAll(async () => { m = await month(); });

  it("R22 stopped: with no closed month before, the opening balances need the accountant", async () => {
    const v = await view(m);
    expect(state(v, 1)).toBe("needs_person");
    expect([2, 3, 6, 7, 13, 14, 15, 16, 17].map((n) => [n, state(v, n)])).toEqual([2, 3, 6, 7, 13, 14, 15, 16, 17].map((n) => [n, "ok"]));
    expect([4, 5, 10].map((n) => state(v, n))).toEqual(["not_applicable", "not_applicable", "not_applicable"]);
    const r = await askClose(m.core, m.shop);
    expect(r.status).toBe("denied");
    expect(says(r)).toContain("opening balances, personal spending, loans and the owners' money, stock and the cost of what was sold, tax");
  });
  it("R23 right: the bank agrees with the books", async () => {
    const [bank] = (await view(m)).reports.bank_reconciliation;
    expect(bank).toMatchObject({ code: "1030", books: "45750.00", bank: "45750.00", difference: "0.00", ok: true, waiting: [], missing: 0 });
  });
  it("R33 stopped: the owner, an AI and a reviewer with no authority can't confirm a check", async () => {
    const plain = await addPerson(m.shop), x = { period: MONTH, control: 8, state: "confirmed", note: "All fine", figures: {} };
    for (const who of [await m.shop.as("owner"), asAgent(await m.shop.as("reviewer"), "helper"), await m.shop.asUser(plain)]) await expect(checkControl(m.core, who, x)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("nobody confirms by hand what the product works out", async () => {
    for (const control of [2, 6, 13, 14, 16, 17, 18]) await expect(checkControl(m.core, await m.shop.as("reviewer"), { period: MONTH, control, state: "confirmed", note: "Trust me", figures: {} })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("R25 stopped: stock figures that can't be right, or are missing, are refused", async () => {
    const t = await m.shop.as("reviewer"), x = { period: MONTH, control: 11, state: "confirmed", note: "Counted" };
    await expect(checkControl(m.core, t, { ...x, figures: {} })).rejects.toThrow("opening, purchases, direct, closing");
    await expect(checkControl(m.core, t, { ...x, figures: { ...STOCK, closing: "9999.00" } })).rejects.toThrow("don't agree");
  });
  it("R33 right: with every check done, the partner signs and the month locks", async () => {
    await confirmAll(m);
    const asked = await askClose(m.core, m.shop);
    expect(asked.status, says(asked)).toBe("needs_approval");
    await expect(answerRequest(m.core, await m.shop.as("owner"), asked.status === "needs_approval" ? asked.proposalId : "", "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await agree(m.core, m.shop, asked)).status).toBe("committed");
    const v = await view(m);
    expect([v.status, state(v, 18)]).toEqual(["Closed", "ok"]);
  });
  it("R18 stopped: nothing is booked in a closed month, through the door or past it", async () => {
    const r = await put(m.core, m.shop, { date: "2026-03-20", who: "Late Shop", memo: "Late", lines: [["6030", "100.00"], ["1030", "-100.00"]] });
    expect([r.status, says(r)]).toEqual(["denied", expect.stringContaining("is closed")]);
    await expect(admin("INSERT INTO entries (company_id, entry_date, memo, idempotency_key) VALUES ($1,'2026-03-20','past the door','x1')", [m.shop.id])).rejects.toThrow("2026-03 is closed");
    await expect(admin("UPDATE periods SET closed_at = NULL WHERE company_id = $1", [m.shop.id])).rejects.toThrow("needs an approved reason");
  });
  it("R22 right: the next month starts from the closed one", async () => {
    const v = await accountsView(m.core, await m.shop.as("reviewer"), "2026-04");
    expect(v.checklist[0]).toMatchObject({ n: 1, state: "ok" });
  });
});

describe("what stops a close", () => {
  it("R23 stopped: a bank difference nobody can explain", async () => {
    const m = await month("45000.00", "49250.00");
    await confirmAll(m);
    const r = await askClose(m.core, m.shop);
    expect([r.status, says(r)]).toEqual(["denied", expect.stringContaining("750.00 PKR that nobody can explain")]);
  });
  it("a check made before the books changed doesn't count any more", async () => {
    const m = await month();
    await confirmAll(m);
    await booked(m.core, m.shop, { date: "2026-03-31", who: "Rent Co", memo: "Rent", lines: [["6020", "900.00"], ["2010", "-900.00"]] });
    const v = await view(m);
    expect([state(v, 8), v.checklist.find((c) => c.n === 8)!.detail]).toEqual(["needs_person", expect.stringContaining("changed after")]);
    expect((await askClose(m.core, m.shop)).status).toBe("denied");
  });
  it("R20 stopped: money in the unresolved accounts", async () => {
    const m = await month();
    await booked(m.core, m.shop, { date: "2026-03-30", who: "Unclear", memo: "Nobody knows", lines: [["2900", "500.00"], ["1010", "-500.00"]] });
    const r = await askClose(m.core, m.shop);
    expect(says(r)).toContain("2900 still holds 500.00 PKR");
  });
  it("R29 stopped: the till says less than nothing, and a wrong count is refused", async () => {
    const m = await month();
    await booked(m.core, m.shop, { date: "2026-03-05", who: "Walk-in customers", memo: "Cash sales", lines: [["1010", "8000.00"], ["4010", "-8000.00"]] });
    const t = await m.shop.as("reviewer"), x = { period: MONTH, control: 5, state: "confirmed", note: "Counted the till" };
    await expect(checkControl(m.core, t, { ...x, figures: { counted_1010: "7000.00", cash_sales_that_day: "8000.00" } })).rejects.toThrow("is out by");
    expect(await checkControl(m.core, t, { ...x, figures: { counted_1010: "8000.00", cash_sales_that_day: "8000.00" } })).toMatchObject({ n: 5, state: "confirmed" });
    await booked(m.core, m.shop, { date: "2026-03-06", who: "Corner Shop", memo: "Paid too much", lines: [["6030", "9000.00"], ["1010", "-9000.00"]] });
    expect((await view(m)).checklist.find((c) => c.n === 5)).toMatchObject({ state: "blocked", detail: expect.stringContaining("less than nothing") });
  });
  it("R31 stopped: an entry with no paper waits for the accountant", async () => {
    const m = await month();
    await booked(m.core, m.shop, { date: "2026-03-15", who: "Corner Shop", memo: "Supplies", lines: [["6030", "1500.00"], ["1030", "-1500.00"]], paper: false });
    expect((await view(m)).checklist.find((c) => c.n === 7)).toMatchObject({ state: "needs_person", detail: expect.stringContaining("1 entry has no paper") });
  });
  it("R33 stopped: an alternate with no right to lock can't sign, and one with it can", async () => {
    const m = await month(), [plain, lock] = [await addPerson(m.shop), await addPerson(m.shop)];
    for (const [user_id, may_lock] of [[plain, false], [lock, true]] as const) await grantAuthority(db, m.shop.id, "operator:test", { user_id, kind: "alternate", may_lock, valid_until: "2099-12-31", evidence_ref: "test letter 5" });
    await confirmAll(m);
    const r = await askClose(m.core, m.shop), id = r.status === "needs_approval" ? r.proposalId : "";
    await expect(answerRequest(m.core, await m.shop.asUser(plain), id, "approve")).rejects.toThrow("doesn't include closing a month");
    expect((await answerRequest(m.core, await m.shop.asUser(lock), id, "approve")).status).toBe("committed");
  });
});

describe("R20 open points", () => {
  it("R20 stopped: a material point blocks the close until the accountant settles it with a paper", async () => {
    const m = await month(), t = await m.shop.as("reviewer");
    await confirmAll(m);
    await openException(m.core, t, { period: MONTH, rule: "R31", what: "The flour receipt can't be read", amount: "4250.00" });
    expect((await askClose(m.core, m.shop)).status).toBe("denied");
    const [x] = (await view(m)).reports.exceptions;
    await expect(settleException(m.core, await m.shop.as("owner"), { id: x!.id, resolution: "It is fine", evidence_ref: "my word" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await settleException(m.core, t, { id: x!.id, resolution: "A clear copy came", evidence_ref: "receipt copy 1" });
    expect((await askClose(m.core, m.shop)).status).toBe("needs_approval");
  });
  it("R20 right: a small point can stay open, and the month says so", async () => {
    const m = await month();
    await openException(m.core, await m.shop.as("reviewer"), { period: MONTH, rule: "R31", what: "A small receipt is missing", amount: "0.00" });
    await close(m);
    expect((await view(m)).status).toBe("Closed with documented minor exceptions");
  });
  it("R20 stopped: small points that are too many or too much together", async () => {
    const m = await month();
    for (let i = 1; i <= 4; i++) await openException(m.core, await m.shop.as("reviewer"), { period: MONTH, rule: "R31", what: `Small receipt ${i}`, amount: "0.00" });
    expect((await view(m)).checklist.find((c) => c.n === 16)).toMatchObject({ state: "blocked" });
  });
  it("R34 stopped: the owner, a viewer and the AI don't learn of a suspicion, and it blocks the close", async () => {
    const m = await month(), secret = "Till slips look changed";
    await confirmAll(m);
    await openException(m.core, await m.shop.as("reviewer"), { period: MONTH, rule: "R29", what: secret, amount: "10.00", confidential: true });
    expect(JSON.stringify(await view(m))).toContain(secret);
    const owner = JSON.stringify(await view(m, "owner"));
    for (const word of [secret, "R29", "confidential", "suspicion"]) expect(owner).not.toContain(word);
    expect((await view(m, "owner")).checklist.find((c) => c.n === 14)).toMatchObject({ state: "needs_person", detail: "Waiting for the accountant to check it." });
    const r = await askClose(m.core, m.shop);
    expect(r.status).toBe("denied");
    expect(says(r)).toContain("nothing material is open");
    expect(says(r)).not.toContain(secret);
  });
});

describe("R18 opening a month again", () => {
  it("R18 right: the partner opens a month again, and the first closing, entries and report stay", async () => {
    const m = await month();
    await close(m);
    await deliverReport(m.core, m.shop.id, MONTH, crypto.randomUUID());
    const first = m.files.kept.get(`company/${m.shop.id}/accounts/${MONTH}-v1.json`)!, ask = async (over = {}) => m.core.door.command(await m.shop.as("owner"), "reopen_period", { period: MONTH, reason: "A supplier bill came late", evidenceRef: "bill copy 7", ...over }, `reopen-${crypto.randomUUID()}`);
    expect(first).toBeTruthy();
    const r = await ask();
    expect(r.status).toBe("needs_approval");
    const other = await addPerson(m.shop);
    await grantAuthority(db, m.shop.id, "operator:test", { user_id: other, kind: "alternate", may_lock: true, valid_until: "2099-12-31", evidence_ref: "test letter 6" });
    await expect(answerRequest(m.core, await m.shop.asUser(other), r.status === "needs_approval" ? r.proposalId : "", "approve")).rejects.toThrow("accounting partner");
    expect((await agree(m.core, m.shop, r)).status).toBe("committed");
    expect((await view(m)).status).toBe("Reopened with authorization");
    await booked(m.core, m.shop, { date: "2026-03-31", who: "Rent Co", memo: "Rent", lines: [["6020", "900.00"], ["2010", "-900.00"]] });
    await close(m);
    await deliverReport(m.core, m.shop.id, MONTH, crypto.randomUUID());
    expect(m.files.kept.get(`company/${m.shop.id}/accounts/${MONTH}-v1.json`)!.body).toEqual(first.body);
    const second = JSON.parse(new TextDecoder().decode(m.files.kept.get(`company/${m.shop.id}/accounts/${MONTH}-v2.json`)!.body));
    expect(second).toMatchObject({ version: 2, reopened: [{ reason: "A supplier bill came late", evidence_ref: "bill copy 7" }] });
    expect(m.files.kept.has(`company/${m.shop.id}/reports/${MONTH}-v1.json`)).toBe(true); // the first report the customer had
  });
  it("R18 stopped: no reason, no reference, or a month that isn't closed", async () => {
    const m = await month(), ask = async (x: object) => m.core.door.command(await m.shop.as("owner"), "reopen_period", x, `reopen-${crypto.randomUUID()}`);
    expect((await ask({ period: MONTH, reason: "oops", evidenceRef: "bill" })).status).toBe("denied");
    expect((await ask({ period: MONTH, reason: "A supplier bill came late", evidenceRef: "a@example.test" })).status).toBe("denied");
    expect(says(await ask({ period: MONTH, reason: "A supplier bill came late", evidenceRef: "bill copy 7" }))).toContain("isn't closed");
  });
});

describe("the reports", () => {
  it("R21 right: the trial balance, profit and balance sheet agree with each other", async () => {
    const m = await month();
    await booked(m.core, m.shop, { date: "2026-03-20", who: "Walk-in customers", memo: "Cash sales", lines: [["1010", "9000.00"], ["4010", "-9000.00"]] });
    const { reports: r } = await view(m);
    expect(r.trial_balance).toMatchObject({ debit: "59000.00", credit: "59000.00" });
    expect(r.profit_and_loss).toMatchObject({ gross_profit: "4750.00", result: "4750.00" });
    expect(r.balance_sheet).toMatchObject({ total_assets: "54750.00", total_liabilities_and_equity: "54750.00", result_since_the_books_began: "4750.00" });
    expect((await accounts(await view(m)).text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain("Result since the books began 4750.00"); // and the page says the same
    expect(r.rules).toContain("drafts that no accountant has approved");
    expect(r.tax.note).toContain("No tax was worked out");
  });
  it("R34 stopped: a viewer, an AI and a plain reviewer can't read the accounts package", async () => {
    const m = await month(), plain = await addPerson(m.shop);
    for (const who of [await m.shop.as("viewer"), asAgent(await m.shop.as("owner"), "helper"), await m.shop.asUser(plain)]) await expect(accountsView(m.core, who, MONTH)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("R24 right: two statements that meet cover the month, and R24 stopped: every missing day is named", () => {
    const f = (first_day: string, last_day: string) => ({ first_day, last_day }), march = { from: "2026-03-01", to: "2026-03-31" };
    expect(gaps([f("2026-03-01", "2026-03-31")], march)).toEqual([]);
    expect(gaps([f("2026-03-01", "2026-03-15"), f("2026-03-16", "2026-03-31")], march)).toEqual([]);
    expect(gaps([f("2026-03-01", "2026-03-15"), f("2026-03-18", "2026-03-31")], march)).toEqual(["2026-03-16 to 2026-03-17"]);
    expect(gaps([], march)).toEqual(["2026-03-01 to 2026-03-31"]);
    expect(gaps([f("2026-03-20", "2026-04-02"), f("2026-02-20", "2026-03-10")], march)).toEqual(["2026-03-11 to 2026-03-19"]);
    expect(gaps([f("2026-03-02", "2026-03-30")], march)).toEqual(["2026-03-01", "2026-03-31"]);
  });
});

describe("R44 the tax status", () => {
  it("R44 stopped: with no check it is never called active, and R44 right: a person's check is kept with who and when", async () => {
    const m = await month(), tax = async () => (await view(m)).checklist.find((c) => c.n === 12)!;
    expect(await tax()).toMatchObject({ state: "needs_person", detail: expect.stringContaining("No tax status was looked up") });
    expect(JSON.stringify(await view(m))).not.toMatch(/\bactive\b/i);
    await checkControl(m.core, await m.shop.as("reviewer"), { period: MONTH, control: 12, state: "confirmed", note: "Looked up three suppliers on the official list on 2026-04-02" });
    expect(await tax()).toMatchObject({ state: "confirmed", detail: expect.stringContaining("official list on 2026-04-02") });
    expect((await admin("SELECT checked_by, checked_at IS NOT NULL AS dated FROM closing_checks WHERE company_id = $1", [m.shop.id]))[0]).toEqual({ checked_by: m.shop.partner, dated: true });
  });
});

describe("the close as a job", () => {
  it("R33 right: it reads the bank account of each line, and asks for the sign-off only when the checks are done", async () => {
    const m = await month(), id = crypto.randomUUID();
    expect(await closePass(m.core, m.shop.id, MONTH, id)).toMatchObject({ remaining: 0 });
    const early = await requestSignOff(m.core, m.shop.id, MONTH, 1, id);
    expect(early).toMatchObject({ status: "denied", message: expect.stringContaining("can't close yet") });
    await confirmAll(m);
    expect(await requestSignOff(m.core, m.shop.id, MONTH, 2, id)).toMatchObject({ status: "needs_approval" });
  });
  it("the last check wakes a waiting close, and the ones before it don't", async () => {
    const tc = testCore(), shop = await makePkShop(); // an empty month with nothing to reconcile but the bank
    await closeByHand(shop, "2026-02");
    const t = await shop.as("reviewer"), confirm = (control: number, figures = {}) => checkControl(tc.core, t, { period: MONTH, control, state: "confirmed", note: "Checked it", figures });
    await confirm(2); await confirm(3, { closing_1030: "0.00" }); await confirm(8);
    expect(tc.woken).toEqual([]);
    await confirm(12);
    expect(tc.woken).toEqual([`${shop.id}:${MONTH}`]);
  });
});
