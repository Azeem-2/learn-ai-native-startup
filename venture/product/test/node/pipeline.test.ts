// The funnel, what a customer costs to win, and who is due a reminder (steps 41 and 48). Every lead here is made up.
import { describe, expect, it } from "vitest";
import { dueForReminder, funnel, readTracker, winCost } from "../../reports/pipeline.ts";

const HEAD = "lead_id,segment,channel,furthest,open,messages_sent,last_message,hours,spend_usd";
const file = (...rows: string[]) => [HEAD, ...rows].join("\n") + "\n";
const leads = readTracker(file(
  "L1,shops,referral,paying,yes,1,2026-03-01,2,0", "L2,shops,referral,pilot,yes,2,2026-03-02,3,10",
  "L3,shops,cold,contacted,yes,1,2026-03-02,0.5,0", "L4,practices,cold,replied,no,2,2026-03-02,0.5,0",
  "L5,shops,cold,contacted,yes,3,2026-03-01,0.5,0", "L6,shops,cold,contacted,no,1,2026-03-01,0.5,0"));

describe("the pipeline", () => {
  it("counts everyone who got at least as far as each stage", () => {
    expect(funnel(leads).map((s) => [s.stage, s.leads, s.fromPrevious])).toEqual([["contacted", 6, null], ["replied", 3, 0.5], ["talked", 2, 2 / 3], ["pilot", 2, 1], ["paying", 1, 0.5]]);
    expect(funnel(leads.filter((l) => l.segment === "practices")).map((s) => s.leads)).toEqual([1, 1, 0, 0, 0]);
  });
  it("a customer's cost counts your own hours, and everyone who said no", () => {
    expect(winCost(leads, 40)).toEqual([
      { channel: "cold", leads: 4, customers: 0, spent: 80, perCustomer: null },
      { channel: "referral", leads: 2, customers: 1, spent: 210, perCustomer: 210 },
    ]);
  });
  it("a reminder is due after 3 days, then 6 more, and never a fourth message", () => {
    const due = (day: string) => dueForReminder(leads, new Date(`${day}T09:00:00Z`)).map((l) => l.lead_id);
    expect(due("2026-03-04")).toEqual([]);
    expect(due("2026-03-05")).toEqual(["L3"]);
    expect(due("2027-01-01")).toEqual(["L3"]); // L5 has had three, L6 said no, and the others answered
    const twice = readTracker(file("L7,shops,cold,contacted,yes,2,2026-03-02,0,0"));
    expect([dueForReminder(twice, new Date("2026-03-07")).length, dueForReminder(twice, new Date("2026-03-08")).length]).toEqual([0, 1]);
  });
  it("refuses a name, an email or a phone number, and says where", () => {
    for (const bad of ["Sam Smith", "sam@shop.example", "+1 555 010 0199"]) expect(() => readTracker(file(`${bad},shops,cold,contacted,yes,1,2026-03-01,0,0`))).toThrow(/Line 2/);
    expect(() => readTracker(file("L1,shops,sam@shop.example,contacted,yes,1,2026-03-01,0,0"))).toThrow(/Line 2/);
    expect(() => readTracker("name,email\nx,y\n")).toThrow(/columns/);
    expect(() => readTracker(file("L1,shops,cold,contacted,yes,1,2026-03-01,0,0", "L1,shops,cold,contacted,yes,1,2026-03-01,0,0"))).toThrow(/twice/);
  });
  it("an empty tracker gives zeros, not an error", () => expect(funnel(readTracker(HEAD + "\n")).map((s) => [s.leads, s.fromPrevious])).toEqual([[0, null], [0, null], [0, null], [0, null], [0, null]]));
});
