// One test per case in SPEC.md. Written before match.ts; see REVIEW.md.
import { describe, expect, it } from "vitest";
import { matchBankLine, type BankLine, type LedgerEntry } from "./match.ts";

const line = (over: Partial<BankLine> = {}): BankLine =>
  ({ id: "B1", date: "2026-03-10", amount: "-4250.00", currency: "USD", reference: null, ...over });
const entry = (id: string, over: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({ id, date: "2026-03-10", amount: "-4250.00", currency: "USD", reference: null, ...over });

describe("matchBankLine", () => {
  it("1. matches the same amount, day and reference", () => {
    expect(matchBankLine(line({ reference: "INV-7" }), [entry("E1", { reference: "INV-7" })])).toEqual({ status: "matched", entryIds: ["E1"] });
  });
  it("2. matches an entry three days away", () => {
    expect(matchBankLine(line(), [entry("E1", { date: "2026-03-13" })])).toEqual({ status: "matched", entryIds: ["E1"] });
  });
  it("3. does not match four days away", () => {
    expect(matchBankLine(line(), [entry("E1", { date: "2026-03-14" })])).toEqual({ status: "unmatched", reason: "no_candidate" });
  });
  it("4. never picks between two possible matches", () => {
    expect(matchBankLine(line(), [entry("E1"), entry("E2")])).toEqual({ status: "ambiguous", entryIds: ["E1", "E2"] });
  });
  it("5. prefers the entry with the same reference", () => {
    expect(matchBankLine(line({ reference: "INV-7" }), [entry("E1"), entry("E2", { reference: "inv-7 " })])).toEqual({ status: "matched", entryIds: ["E2"] });
  });
  it("6. matches a split payment that shares the reference", () => {
    const parts = [entry("E1", { amount: "-4000.10", reference: "INV-7" }), entry("E2", { amount: "-249.90", reference: "INV-7" })];
    expect(matchBankLine(line({ reference: "INV-7" }), parts)).toEqual({ status: "matched", entryIds: ["E1", "E2"] });
  });
  it("7. does not match unrelated entries that happen to add up", () => {
    expect(matchBankLine(line(), [entry("E1", { amount: "-4000.00" }), entry("E2", { amount: "-250.00" })]).status).toBe("unmatched");
  });
  it("8. never matches a refund to a purchase", () => {
    expect(matchBankLine(line({ amount: "4250.00" }), [entry("E1")])).toEqual({ status: "unmatched", reason: "no_candidate" });
  });
  it("9. never matches across currencies, and says why", () => {
    expect(matchBankLine(line(), [entry("E1", { currency: "EUR" })])).toEqual({ status: "unmatched", reason: "currency_mismatch" });
  });
  it("10. does not match by amount when the references differ", () => {
    expect(matchBankLine(line({ reference: "INV-7" }), [entry("E1", { reference: "INV-8" })]).status).toBe("unmatched");
  });
  it("11. handles no entries", () => {
    expect(matchBankLine(line(), [])).toEqual({ status: "unmatched", reason: "no_candidate" });
  });
  it.each([["amount", { amount: "4,250" }], ["amount", { amount: "1e3" }], ["date", { date: "2026-02-30" }]])("12. refuses a bad %s", (field, bad) => {
    expect(() => matchBankLine(line(bad), [entry("E1")])).toThrow(field);
  });
  it("13. answers quickly for 5,000 entries", () => {
    const many = Array.from({ length: 5000 }, (_, i) => entry(`E${i}`, { amount: `-${i + 1}.01` }));
    const started = performance.now();
    matchBankLine(line({ reference: "INV-7" }), many);
    expect(performance.now() - started).toBeLessThan(1000);
  });
  it("gives an ambiguous answer when two different splits both add up", () => {
    const ref = { reference: "INV-7" };
    const parts = [entry("E1", { amount: "-4000.00", ...ref }), entry("E2", { amount: "-250.00", ...ref }), entry("E3", { amount: "-250.00", ...ref })];
    expect(matchBankLine(line(ref), parts)).toEqual({ status: "ambiguous", entryIds: ["E1", "E2", "E3"] });
  });
});
