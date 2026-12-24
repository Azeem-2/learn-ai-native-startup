// Our logs help us find a fault. They never repeat what a person typed.
import { describe, expect, it } from "vitest";
import { safeError } from "../../src/core/log.ts";
import { ACTIONS, protect } from "../../src/privacy/privacy.ts";
import { testCore } from "../support/core.ts";

describe("an error in the logs", () => {
  it.each([
    ['invalid input syntax for type uuid: "Nadia Example"', "invalid input syntax for type uuid: […]"],
    ['relation "app_reads" does not exist', 'relation "app_reads" does not exist'],
    ["Key (email)=(nadia@example.com) already exists.", "Key (email)=[…] already exists."],
    ["no account for nadia@example.com or +92 300 555 0199", "no account for [PRIVATE_EMAIL] or [PRIVATE_PHONE]"],
    ["row 7 has 4111 1111 1111 1111 and 92300555", "row 7 has [ACCOUNT_NUMBER] and [number]"],
    ["It didn't answer and can't be reached", "It didn't answer and can't be reached"],
  ])("%s", (message, shown) => expect(safeError(new Error(message))).toBe(shown));
  it("is short, and copes with anything thrown", () => {
    expect(safeError("x".repeat(5000))).toHaveLength(300);
    expect(safeError(undefined)).toBe("undefined");
  });
});
describe("what a chat sends to a model", () => {
  it("leaves out numbers and addresses the work doesn't need, keeps names and amounts, and doesn't wait for the filter", async () => {
    const down = testCore({ privacy: { detect: async () => { throw new Error("down"); }, actions: ACTIONS } }).core;
    expect((await protect(down, "co_x", "conversation", "Paid Nadia 4,500.00 on 2026-03-10 for paper, call her on +92 300 555 0199, card number 4111 1111 1111 1111")).text)
      .toBe("Paid Nadia 4,500.00 on 2026-03-10 for paper, call her on [PRIVATE_PHONE], card number [ACCOUNT_NUMBER]");
  });
});
