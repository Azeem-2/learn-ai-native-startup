// The founder's tools for the pilot: what may come in, and how a result is worked out. All the data here is made up.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import price from "../../reports/pilot-price.json" with { type: "json" };
import { judge, monthMoney, readPilot, score, TARGETS, type Line, type Month } from "../../reports/pilot.ts";
import { cleaned, openSet, personal, whereIs } from "../../scripts/pilot-intake.ts";

describe("personal details in a file", () => {
  const file = "date,details,amount\n2026-10-01,Rent to 35202-1234567-1,100\n2026-10-02,Easypaisa 0300-1234567,50\n2026-10-03,PK36SCBL0000001123456702,20\n2026-10-04,NTN 1234567-8,5\n2026-10-05,mail someone@example.com,1\n2026-10-06,Acc 01234567890123,9";
  it("finds each kind with its line, and never repeats what it found", () => {
    const found = personal(file);
    expect(found).toEqual([{ kind: "cnic", line: 2 }, { kind: "phone", line: 3 }, { kind: "iban", line: 4 }, { kind: "ntn", line: 5 }, { kind: "email", line: 6 }, { kind: "account", line: 7 }]);
    expect(JSON.stringify(found)).not.toMatch(/35202|1234567|someone/);
  });
  it("leaves dates, amounts and invoice numbers alone", () => {
    expect(personal("2026-10-01,INV-20261001,1250000.00\n31/10/2026,Cheque 004512,-45000.50")).toEqual([]);
  });
  it("finds a number written with spaces, or as +92", () => {
    expect(personal("35202 1234567 1\n+92 300 1234567\n00923001234567").map((f) => f.kind)).toEqual(["cnic", "phone", "phone"]);
  });
  it("puts the same token in place of the same detail in every file, and another key gives another token", async () => {
    const [a, b, c] = [await cleaned("to 0300-1234567", "key-one"), await cleaned("from 03001234567, and 0301-7654321", "key-one"), await cleaned("to 0300-1234567", "key-two")];
    const token = /phone-[0-9a-f]{10}/.exec(a)![0];
    expect(b).toContain(token);
    expect(new Set(b.match(/phone-[0-9a-f]{10}/g)).size).toBe(2);
    expect(c).not.toContain(token);
    expect(personal(a + b)).toEqual([]);
  });
  it("puts a token in place of a name only when a person lists it, whole words only", async () => {
    const out = await cleaned("Paid Test Person for test personnel", "key-one", ["Test Person"]);
    expect(out).toMatch(/^Paid name-[0-9a-f]{10} for test personnel$/);
  });
});

describe("where the pilot's files are", () => {
  it("refuses a folder inside this repository", () => {
    expect(() => whereIs(new URL("../..", import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, ""))).toThrow(/outside the repository/);
    expect(whereIs(new URL("../../../../../", import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, ""))).toBeTruthy(); // the folder above it
  });
  it("opens the practice month at any time, and the blind month only for the exact rules that were frozen", () => {
    const now = "a".repeat(64);
    expect(openSet("dev", null, now)).toBe("dev-2026-10");
    expect(() => openSet("blind", null, now)).toThrow(/Freeze/);
    expect(() => openSet("blind", { package_sha256: "b".repeat(64), commit: "c".repeat(40) }, now)).toThrow(/changed since/);
    expect(() => openSet("blind", { package_sha256: now, commit: "" }, now)).toThrow(/commit/);
    expect(openSet("blind", { package_sha256: now, commit: "c".repeat(40) }, now)).toBe("blind-2026-11");
  });
});

const line = (over: Partial<Line> = {}): Line => ({ shop: "A", month: "2026-10", id: crypto.randomUUID(), right_account: "5015", needs_person: false, high_risk: false, its_account: "5015", asked: false, posted_alone: true, evidence: true, ...over });
const times = (n: number, over: Partial<Line> = {}) => Array.from({ length: n }, () => line(over));
const month = (over: Partial<Month> = {}): Month => ({ shop: "A", month: "2026-10", closed: true, blind: false, duplicates: 0, unbalanced: 0, unexplained: "0.00", material_open: 0, wrong_approvals: 0, leaks: 0, minutes_before: 120, minutes_now: 50, founder_minutes: 30, answer_hours: "4.0", partner_fee: "7500.00", other_costs: "900.00", keeps_paying: null, ...over });

describe("the score", () => {
  it("counts what was right, what was asked, and what should have been asked, each on its own", () => {
    const r = score([...times(6), line({ its_account: "6020" }), line({ needs_person: true, asked: true, posted_alone: false, its_account: null }), line({ needs_person: true }), line({ asked: true, posted_alone: false })], []);
    expect(r).toMatchObject({ lines: 10, right_alone: 7, wrong_alone: 1, right_to_ask: 1, missed: 1, needless: 1, coverage: "80.00", accuracy: "88.88", accuracy_alone: "85.71", recall: "50.00" });
  });
  it("never shows accuracy on a few easy lines without saying how few they were", () => {
    const r = score([...times(2), ...times(98, { its_account: null, asked: true, posted_alone: false })], []);
    expect([r.accuracy, r.coverage]).toEqual(["100.00", "2.00"]);
    expect(judge(r).find((t) => t.metric === "Overall classification accuracy")!.said).toContain("on 2.00% of the lines");
  });
  it("rounds down, so 94.999 is never shown as 95", () => {
    expect(score([...times(94_999), ...times(5_001, { its_account: "6020" })], []).accuracy).toBe("94.99");
  });
  it("compares the accountant's time with and without Ledger Desk on the same months only", () => {
    expect(score(times(100), [month(), month({ shop: "B", minutes_before: null, minutes_now: 500 })])).toMatchObject({ time_saved: "58.33", founder_minutes: 60 });
  });
  it("adds up exact money", () => {
    expect(score([], [month({ unexplained: "0.10", partner_fee: "0.10" }), month({ shop: "B", unexplained: "-0.10", partner_fee: "0.20" })])).toMatchObject({ unexplained: "0.20", partner_fees: "0.30" });
  });
});

describe("the targets", () => {
  it("says 'not measured' for every target when there is no data, and never 'reached'", () => {
    const all = judge(score([], []));
    expect(all).toHaveLength(TARGETS.length);
    expect(new Set(all.map((t) => t.state))).toEqual(new Set(["not measured"]));
  });
  it("reaches a target exactly at its limit, and misses it just past it", () => {
    const state = (lines: Line[], months: Month[], metric: string) => judge(score(lines, months)).find((t) => t.metric === metric)!.state;
    expect([state([...times(95), ...times(5, { its_account: "6020" })], [], "Overall classification accuracy"), state([...times(94), ...times(6, { its_account: "6020" })], [], "Overall classification accuracy")]).toEqual(["reached", "missed"]);
    expect([state(times(100), [month({ minutes_now: 60 })], "Review time for 100 lines"), state(times(100), [month({ minutes_now: 59 })], "Review time for 100 lines")]).toEqual(["missed", "reached"]);
    expect([state([], [month({ unexplained: "0.01" })], "Unexplained bank difference"), state([], [month()], "Unexplained bank difference")]).toEqual(["missed", "reached"]);
  });
  it("counts a blind month only when it was frozen first", () => {
    expect(judge(score(times(1), [month()])).find((t) => t.metric === "Months tested blind")!.state).toBe("missed");
    expect(judge(score(times(1), [month({ blind: true })])).find((t) => t.metric === "Months tested blind")!.state).toBe("reached");
  });
});

describe("reading the pilot's own tables", () => {
  const folder = (lines: string, months: string) => { const d = mkdtempSync(join(tmpdir(), "pilot-")); writeFileSync(join(d, "lines.csv"), lines); writeFileSync(join(d, "months.csv"), months); return d; };
  const L = "shop,month,id,right_account,needs_person,high_risk,its_account,asked,posted_alone,evidence", M = "shop,month,closed,duplicates,unbalanced,unexplained,material_open,wrong_approvals,leaks,minutes_before,minutes_now,founder_minutes,answer_hours,partner_fee,other_costs,keeps_paying";
  it("reads lines and months, and an empty cell is 'not known', not zero", () => {
    const { lines, months } = readPilot(folder(`${L}\nA,2026-10,1,5015,no,no,5015,no,yes,yes`, `${M}\nA,2026-10,yes,0,0,0.00,0,0,0,,45,10,,7500.00,,`), false);
    expect(lines).toHaveLength(1);
    expect(months[0]).toMatchObject({ closed: true, minutes_before: null, minutes_now: 45, other_costs: null, keeps_paying: null, blind: false });
  });
  it("refuses a line twice, a wrong heading, and a value it can't read, and says where", () => {
    const one = "A,2026-10,1,5015,no,no,5015,no,yes,yes";
    expect(() => readPilot(folder(`${L}\n${one}\n${one}`, M), false)).toThrow(/lines\.csv, line 3/);
    expect(() => readPilot(folder("shop,month\nA,2026-10", M), false)).toThrow(/lines\.csv.*right_account/);
    expect(() => readPilot(folder(`${L}\nA,2026-10,1,5015,maybe,no,5015,no,yes,yes`, M), false)).toThrow(/line 2.*needs_person/);
  });
});

describe("the price by number of lines", () => {
  it("is the proposal on file, and it isn't the price customers pay", () => {
    expect(price).toMatchObject({ status: expect.stringContaining("Not in use"), price: "15000.00", lines_included: 100, partner_fee: "7500.00", partner_fee_for_each_extra_block: "3000.00" });
  });
  it("adds one partner fee for each extra block that was started", () => {
    expect([0, 100, 101, 200, 201].map((n) => monthMoney(n, price).partner)).toEqual(["7500.00", "7500.00", "10500.00", "10500.00", "13500.00"]);
  });
  it("says what is left before other costs, and gives no price nobody has decided", () => {
    expect(monthMoney(100, price)).toMatchObject({ customer: "15000.00", left: "7500.00" });
    expect(monthMoney(140, price)).toMatchObject({ customer: null, left: null });
    expect(monthMoney(140, { ...price, price_for_each_extra_block: "4000.00" })).toMatchObject({ customer: "19000.00", left: "8500.00" });
  });
});
