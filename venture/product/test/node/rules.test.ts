import { describe, expect, it } from "vitest";
import { Rules } from "../../src/ksor/rules.ts";

const rules = (names: string[]) => new Rules({ synthetic: true, built_from: "test", documents: [{ document: "d.md", version: "a".repeat(64), title: "d", text: "d", policies: [{ kind: "category", counterparties: names, direction: "out", account: "6100" }] }] });
const hit = (known: string, seen: string) => rules([known]).categoryFor(seen, "-1.00") !== null;

describe("matching a supplier's name", () => {
  it.each([["Café Río", "CAFE RIO", true], ["O'Neil & Sons", "O NEIL  SONS", true], ["Paper Barn", "Paper Barm", false],
    ["کاغذ گھر", "کاغذ گھر", true], ["کاغذ گھر", "روشنی مارٹ", false], ["紙の店", "本の店", false], ["कागज़ घर", "कागज़ी घर", false], ["--", "!!", false]])("%s and %s: %s", (known, seen, same) => expect(hit(known, seen)).toBe(same));
});

describe("how far apart a bank line and its entry may be", () => {
  const doc = (document: string, policies: object[]) => ({ document, version: "a".repeat(64), title: "d", text: "d", policies }), set = (...docs: ReturnType<typeof doc>[]) => new Rules({ synthetic: true, built_from: "test", documents: docs } as never);
  it("is the rule for that kind of payment, or the one for every payment, whichever is shorter", () => {
    const r = set(doc("all.md", [{ kind: "match_window", days: 10 }]), doc("kinds.md", [{ kind: "match_window", days: 2, working: true, method: "transfer" }, { kind: "match_window", days: 45, method: "cheque" }]));
    expect(r.matchWindow()).toMatchObject({ days: 10, working: false, rule: { document: "all.md" } });
    expect(r.matchWindow("transfer")).toMatchObject({ days: 2, working: true, rule: { document: "kinds.md" } });
    expect(r.matchWindow("cheque")).toMatchObject({ days: 10, rule: { document: "all.md" } });
  });
  it("is nothing for a kind no rule covers", () => {
    expect(set(doc("kinds.md", [{ kind: "match_window", days: 45, method: "cheque" }])).matchWindow("card")).toBeNull();
    expect(set().matchWindow()).toBeNull();
  });
});
