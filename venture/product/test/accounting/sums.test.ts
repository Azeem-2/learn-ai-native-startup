// The accountant's sums, on made-up figures. Every amount is an exact decimal. The names say which draft rule each one checks.
import { describe, expect, it } from "vitest";
import { ages, cashWarnings, cogs, depreciation, material, minorLimit, payroll, reconcile, rupees, sample, settlement, spread, till } from "../../src/accounting/sums.ts";
import { add } from "../../src/core/money.ts";
import type { Entry } from "../../src/dsor/port.ts";

const entry = (date: string, counterparty: string, lines: [string, string][], over: Partial<Entry> = {}): Entry => ({ id: crypto.randomUUID(), date, memo: "", counterparty, documentId: null, bankLineId: null, lines: lines.map(([account, amount]) => ({ account, amount, currency: "PKR" })), ...over });

describe("cash, cards and stock", () => {
  it("R11 right: a till that is out by less than the lower limit is accepted, and the difference is shown", () => {
    const r = till({ opening: "5000.00", received: "50000.00", paid: "3000.00", banked: "40000.00", counted: "11920.00", cash_sales: "50000.00" });
    expect(r).toEqual({ expected: "12000.00", difference: "-80.00", allowed: "100.00", ok: true });
  });
  it.each([["11850.00", "50000.00", "100.00"], ["11749.99", "900000.00", "250.00"], ["12000.01", "0.00", "0.00"]])("R11 stopped: counted %s with cash sales of %s is over the limit of %s", (counted, cash_sales, allowed) => {
    expect(till({ opening: "5000.00", received: "50000.00", paid: "3000.00", banked: "40000.00", counted, cash_sales })).toMatchObject({ allowed, ok: false });
  });
  it("R10 right: gross sales less every deduction is what the bank received", () => {
    expect(settlement({ gross: "100000.00", fees: "2000.00", refunds: "32000.00", chargebacks: "0.00", taxes: "0.00", received: "66000.00" })).toEqual({ expected: "66000.00", difference: "0.00", ok: true });
  });
  it("R10 stopped: a settlement that is short is never called fees", () => {
    expect(settlement({ gross: "100000.00", fees: "2000.00", refunds: "0.00", chargebacks: "0.00", taxes: "0.00", received: "66000.00" })).toMatchObject({ difference: "-32000.00", ok: false });
  });
  it("R25 right: opening stock, purchases and direct costs less closing stock is the cost of what was sold", () => {
    expect(cogs({ opening: "200000.00", purchases: "500000.00", direct: "20000.00", closing: "220000.00", revenue: "800000.00", last_margin: "41.0" })).toEqual({ cogs: "500000.00", margin_percent: "37.50", points: "-3.50", relative_percent: "-8.54", look: true });
  });
  it("R25 stopped: stock that costs less than nothing is refused, and no sales give no margin", () => {
    expect(() => cogs({ opening: "0.00", purchases: "10.00", direct: "0.00", closing: "20.00", revenue: "5.00" })).toThrow(/closing stock/i);
    expect(cogs({ opening: "10.00", purchases: "0.00", direct: "0.00", closing: "0.00", revenue: "0.00" })).toMatchObject({ margin_percent: null, look: false });
  });
  it("R15 right: gross pay less deductions is what was paid, and R15 stopped: anything else isn't", () => {
    expect(payroll({ gross: "120000.00", deductions: "20000.00", paid: "100000.00" })).toEqual({ expected: "100000.00", difference: "0.00", ok: true });
    expect(payroll({ gross: "120000.00", deductions: "20000.00", paid: "120000.00" })).toMatchObject({ difference: "20000.00", ok: false });
  });
});

describe("the bank", () => {
  it("R23 right: timing differences explain the gap between the books and the bank", () => {
    expect(reconcile({ books: "95000.00", bank: "100000.00", not_on_statement: ["-5000.00"], not_in_books: [] })).toEqual({ explained: "100000.00", difference: "0.00", ok: true });
    expect(reconcile({ books: "95000.00", bank: "100250.00", not_on_statement: ["-5000.00"], not_in_books: ["250.00"] }).ok).toBe(true);
  });
  it("R23 stopped: one paisa that nobody can explain is too much", () => {
    expect(reconcile({ books: "95000.00", bank: "100000.00", not_on_statement: ["-4999.99"], not_in_books: [] })).toMatchObject({ difference: "0.01", ok: false });
  });
});

describe("time", () => {
  it("R16 right: a year of insurance is spread over twelve months, and the parts add up", () => {
    expect(spread("120000.00", 12)).toEqual(new Array(12).fill("10000.00"));
    const parts = spread("100000.00", 12);
    expect([parts[0], parts[11], add(parts)]).toEqual(["8333.33", "8333.37", "100000.00"]);
  });
  it("R16 stopped: nothing can be spread over no months", () => { expect(() => spread("1.00", 0)).toThrow(/month/); expect(() => spread("1.00", 1.5)).toThrow(/month/); });
  it("R28 right: straight line and reducing balance give each month's share, and stop at the end", () => {
    const asset = { cost: "130000.00", residual: "10000.00", life_months: 60, in_use: "2026-01-10" };
    expect(depreciation({ ...asset, method: "straight_line" }, "2026-01")).toEqual({ month: "2000.00", so_far: "2000.00", carrying: "128000.00" });
    expect(depreciation({ ...asset, method: "straight_line" }, "2030-12")).toEqual({ month: "2000.00", so_far: "120000.00", carrying: "10000.00" });
    expect(depreciation({ ...asset, method: "straight_line" }, "2031-01")).toEqual({ month: "0.00", so_far: "120000.00", carrying: "10000.00" });
    expect(depreciation({ ...asset, method: "reducing_balance", yearly_percent: "12" }, "2026-02")).toEqual({ month: "1287.00", so_far: "2587.00", carrying: "127413.00" });
  });
  it("R28 stopped: no method or rate is guessed, and nothing starts before the asset is in use", () => {
    expect(() => depreciation({ cost: "100.00", residual: "0.00", life_months: 60, in_use: "2026-01-10", method: "reducing_balance" }, "2026-02")).toThrow(/rate/);
    expect(depreciation({ cost: "100.00", residual: "0.00", life_months: 10, in_use: "2026-03-10", method: "straight_line" }, "2026-02")).toMatchObject({ month: "0.00", carrying: "100.00" });
  });
  it("R17 right: a foreign amount becomes rupees at a given rate, rounded to the paisa", () => {
    expect([rupees("400.00", "280.50"), rupees("0.01", "280.4567"), rupees("-400.00", "280.50")]).toEqual(["112200.00", "2.80", "-112200.00"]);
  });
  it("R17 stopped: no rate, no amount", () => { for (const rate of ["", "0", "-3", "abc"]) expect(() => rupees("400.00", rate)).toThrow(/rate/); });
});

describe("who owes what", () => {
  const book = [entry("2026-01-05", "Karim Traders", [["1100", "10000.00"], ["4030", "-10000.00"]]), entry("2026-02-20", "Karim Traders", [["1030", "6000.00"], ["1100", "-6000.00"]]),
    entry("2026-03-20", "Karim Trading", [["1100", "500.00"], ["4030", "-500.00"]]), entry("2026-03-25", "Noor Store", [["1030", "300.00"], ["1100", "-300.00"]])];
  it("R26 right: payments settle the oldest invoice first, and what is left is grouped by age", () => {
    expect(ages(book, "1100", "2026-03-31")).toEqual([
      { name: "Karim Traders", open: "4000.00", "0-30": "0.00", "31-60": "0.00", "61-90": "4000.00", "over 90": "0.00" },
      { name: "Karim Trading", open: "500.00", "0-30": "500.00", "31-60": "0.00", "61-90": "0.00", "over 90": "0.00" },
      { name: "Noor Store", open: "-300.00", "0-30": "-300.00", "31-60": "0.00", "61-90": "0.00", "over 90": "0.00" }]);
  });
  it("R27 right: what we owe is aged the same way, and R27 stopped: a paid bill is gone", () => {
    const bills = [entry("2025-12-01", "Flour Mill", [["5010", "40000.00"], ["2010", "-40000.00"]]), entry("2026-03-02", "Flour Mill", [["2010", "15000.00"], ["1030", "-15000.00"]])];
    expect(ages(bills, "2010", "2026-03-31")).toMatchObject([{ name: "Flour Mill", open: "25000.00", "over 90": "25000.00" }]);
    expect(ages([...bills, entry("2026-03-09", "flour mill", [["2010", "25000.00"], ["1030", "-25000.00"]])], "2010", "2026-03-31")).toEqual([]);
  });
});

describe("what is small enough", () => {
  it("R20 right: minor exceptions together may reach the lower of 2,500 and half a percent of the month's costs", () => {
    expect([minorLimit("1000000.00"), minorLimit("200000.00"), minorLimit("0.00")]).toEqual(["2500.00", "1000.00", "0.00"]);
  });
  it("R20 stopped: a shop with no profit gets no material amount until the accountant decides the formula", () => {
    expect(material({ revenue: "1000000.00", profit: "200000.00" })).toEqual({ amount: "6000.00", pending: null });
    expect(material({ revenue: "9000000.00", profit: "2000000.00" })).toEqual({ amount: "25000.00", pending: null });
    expect(material({ revenue: "1000000.00", profit: "-1.00" })).toEqual({ amount: null, pending: "P1" });
    expect(material({ revenue: "1000000.00", profit: "0.00" })).toEqual({ amount: null, pending: "P1" });
  });
  it("R31 right: the sample is a fifth, ten at least, all when there are fewer, and the higher share when risk is higher", () => {
    const ids = Array.from({ length: 80 }, (_, i) => `e${i}`);
    expect([sample(ids, false, "seed").length, sample(ids, true, "seed").length, sample(ids.slice(0, 30), false, "seed").length, sample(ids.slice(0, 7), false, "seed").length]).toEqual([16, 40, 10, 7]);
    expect(sample(ids, false, "seed")).toEqual(sample([...ids].reverse(), false, "seed"));
  });
  it("R31 stopped: nobody can guess which ones are picked without the seed", () => {
    const ids = Array.from({ length: 80 }, (_, i) => `e${i}`);
    expect(sample(ids, false, "seed")).not.toEqual(sample(ids, false, "another seed"));
  });
});

describe("cash and tax", () => {
  const pay = (day: string, account: string, amount: string, from = "1010") => entry(day, "Meat Shop", [[account, amount], [from, `-${amount}`]]);
  const names = { "5015": "Merchandise Purchases", "6030": "Utilities" };
  it("R43 right: large cash payments, and a large total under one account, give a warning with no tax amount", () => {
    const w = cashWarnings([pay("2026-03-01", "5015", "55000.00"), ...Array.from({ length: 9 }, (_, i) => pay(`2026-03-0${i + 1}`, "5015", "24000.00"))], ["1010"], names);
    expect(w).toEqual([expect.stringMatching(/2026-03-01.*Merchandise Purchases.*55000\.00.*one payment/), expect.stringMatching(/Merchandise Purchases.*271000\.00.*together/)]);
    expect(w.join()).not.toMatch(/disallow(ed|ance) of|tax of/i);
  });
  it("R43 stopped: utilities, bank payments and small amounts give none", () => {
    expect(cashWarnings([pay("2026-03-01", "6030", "300000.00"), pay("2026-03-01", "5015", "300000.00", "1030"), pay("2026-03-01", "5015", "25000.00")], ["1010"], names)).toEqual([]);
  });
});
