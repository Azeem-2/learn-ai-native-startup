// Who may approve, up to which limits, and what happens when the authority runs out. Made-up books, the real door.
import { beforeAll, describe, expect, it } from "vitest";
import { endAuthority, grantAuthority, liftSuspension, suspendRule } from "../../src/accounting/authority.ts";
import { answerRequest, createApprovalLink, reviewersOf } from "../../src/core/approvals.ts";
import { asAgent, systemTenant, type Tenant } from "../../src/core/tenant.ts";
import { addPerson, admin, agree, booked, db, ifAdmitted, makePkShop, put, says, testCore, type Case, type PkShop } from "../support/pack.ts";

const flour = (amount: string, over: Partial<Case> = {}): Case => ({ date: "2026-03-10", who: "Metro Flour", memo: "Flour for the week", lines: [["5015", amount], ["1030", `-${amount}`]], ...over });
const alternate = async (shop: PkShop, x: { may_lock?: boolean; until?: string } = {}) => {
  const id = await addPerson(shop), made = await grantAuthority(db, shop.id, "operator:test", { user_id: id, kind: "alternate", may_lock: x.may_lock ?? false, valid_until: x.until ?? "2099-12-31", evidence_ref: "test letter 2" });
  return { id, grant: made.id };
};
const request = async (shop: PkShop, amount: string, core = testCore().core) => { const r = await put(core, shop, flour(amount)); if (r.status !== "needs_approval") throw new Error(JSON.stringify(r)); return { core, r }; };

describe("R33 who may approve", () => {
  let shop: PkShop;
  beforeAll(async () => { shop = await makePkShop(); });
  const tries = async (who: Tenant, amount = "2000.00") => { const { core, r } = await request(shop, amount); return answerRequest(core, who, r.proposalId, "approve"); };

  it("R33 right: the partner approves", async () => { expect((await tries(await shop.as("reviewer"))).status).toBe("committed"); });
  it("R33 stopped: the owner, a viewer, the AI and a reviewer with no written authority can't approve", async () => {
    const other = await addPerson(shop); // a reviewer by role, with no written authority
    for (const who of [await shop.as("owner"), await shop.as("viewer"), asAgent(await shop.as("reviewer"), "bookkeeper"), await systemTenant(db, shop.id, "close"), await shop.asUser(other)])
      await expect(tries(who)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await admin("SELECT count(*)::int AS n FROM entries WHERE company_id = $1", [shop.id]))[0]!.n).toBe(1); // only what the partner approved
  });
  it("R33 right: the owner can take their own request back", async () => {
    const { core, r } = await request(shop, "2100.00");
    expect((await answerRequest(core, await shop.as("owner"), r.proposalId, "reject")).status).toBe("rejected");
  });
  it("R33 stopped: nobody approves what they asked for", async () => {
    const core = testCore().core, r = await put(core, shop, flour("2200.00"), {}, "reviewer");
    expect(r.status).toBe("needs_approval");
    await expect(answerRequest(core, await shop.as("reviewer"), r.status === "needs_approval" ? r.proposalId : "", "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("R33 stopped: an owner is never given the authority, and it can't hold a phone number or an email", async () => {
    await expect(grantAuthority(db, shop.id, "operator:test", { user_id: shop.people.owner, kind: "partner", may_lock: true, valid_until: null, evidence_ref: "test letter 3" })).rejects.toThrow("reviewer role");
    const { Grant } = await import("../../src/accounting/authority.ts");
    for (const evidence_ref of ["someone@example.test", "call 0300 1234567 89"]) expect(Grant.safeParse({ user_id: "x", kind: "partner", evidence_ref }).success).toBe(false);
    await expect(grantAuthority(db, shop.id, "operator:test", { user_id: shop.people.reviewer, kind: "alternate", may_lock: false, valid_until: null, evidence_ref: "test letter 4" })).rejects.toThrow("last day");
  });
  it("R33 right: only people with authority are asked, and an approval link works for nobody else", async () => {
    const core = testCore().core, plain = await addPerson(shop), asked = await reviewersOf(core, await shop.as("owner"), {});
    expect(asked).toEqual([shop.people.reviewer]);
    const { r } = await request(shop, "2300.00", core);
    await expect(createApprovalLink(core, await shop.as("owner"), r.proposalId, plain)).rejects.toBeTruthy();
  });
});

describe("R19 the limits", () => {
  let shop: PkShop;
  beforeAll(async () => { shop = await makePkShop(); for (const month of ["01", "02"]) await booked(testCore().core, shop, flour("9000.00", { date: `2026-${month}-10` })); });
  const rules = ifAdmitted(), judged = async (amount: string, date: string) => { const own = await makePkShop(), core = testCore({ rules }).core; for (const month of ["01", "02"]) await agreeOrDone(core, own, await put(core, own, flour("9000.00", { date: `2026-${month}-10` }))); return put(core, own, flour(amount, { date })); };
  const agreeOrDone = async (core: ReturnType<typeof testCore>["core"], s: PkShop, r: Awaited<ReturnType<typeof put>>) => (r.status === "committed" ? r : agree(core, s, r));

  it("R01 right: with an approved rule, an ordinary purchase from a known supplier posts by itself", async () => { const r = await judged("9500.00", "2026-03-11"); expect([r.status, says(r)]).toEqual(["committed", ""]); });
  it("R19 right: exactly 10,000.00 posts by itself under an approved rule", async () => { expect((await judged("10000.00", "2026-03-11")).status).toBe("committed"); });
  it("R19 stopped: 10,000.01 needs a person", async () => { const r = await judged("10000.01", "2026-03-11"); expect(r.status).toBe("needs_approval"); expect(says(r)).toContain("over 10000.00 PKR"); });
  it("R19 right: 24,999.99 needs a person, and an alternate is enough", async () => {
    const own = await makePkShop(), other = await alternate(own), { core, r } = await request(own, "24999.99");
    expect((await answerRequest(core, await own.asUser(other.id), r.proposalId, "approve")).status).toBe("committed");
  });
  it("R19 stopped: 25,000.00 needs the partner, so an alternate is refused", async () => {
    const own = await makePkShop(), other = await alternate(own), { core, r } = await request(own, "25000.00");
    expect(says(r)).toContain("25000.00 PKR or more");
    await expect(answerRequest(core, await own.asUser(other.id), r.proposalId, "approve")).rejects.toThrow("accounting partner");
    expect(await reviewersOf(core, await own.as("owner"), {}, undefined, "partner")).toEqual([own.partner]);
    expect((await answerRequest(core, await own.as("reviewer"), r.proposalId, "approve")).status).toBe("committed");
  });
  it("R31 right: 1,000.00 with no paper is fine, and R31 stopped: 1,000.01 isn't", async () => {
    const core = testCore({ rules }).core, at = (amount: string) => put(core, shop, flour(amount, { paper: false, date: "2026-03-12" }));
    expect(says(await at("1000.00"))).not.toContain("No receipt");
    expect(says(await at("1000.01"))).toContain("No receipt or invoice is linked");
  });
  it("R20 stopped: nobody knows what it was, so it can't be a cost", async () => {
    const core = testCore().core, r = await put(core, shop, flour("700.00", { who: "Unclear", memo: "Unknown payment" }));
    expect(says(r)).toContain("belongs in the unresolved accounts");
    expect((await agree(core, shop, await put(core, shop, { date: "2026-03-13", who: "Unclear", memo: "Unknown payment", lines: [["2900", "700.00"], ["1030", "-700.00"]] }))).status).toBe("committed"); // R20 right
  });
});

describe("R33 when the authority runs out", () => {
  it("R33 stopped: after the last day, and after it is ended, at once", async () => {
    const shop = await makePkShop(), late = await alternate(shop), gone = await alternate(shop), { core, r } = await request(shop, "2000.00");
    await admin("UPDATE review_authorities SET valid_from = current_date - 9, valid_until = current_date - 1 WHERE id = $1", [late.grant]);
    const held = await shop.asUser(gone.id); // signed in before it ended
    await endAuthority(db, shop.id, "operator:test", gone.grant, "left the firm");
    for (const who of [await shop.asUser(late.id), held]) await expect(answerRequest(core, who, r.proposalId, "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await reviewersOf(core, await shop.as("owner"), {})).toEqual([shop.partner]);
  });
  it("R33 stopped: someone who is no longer a reviewer holds nothing", async () => {
    const shop = await makePkShop(), other = await alternate(shop), { core, r } = await request(shop, "2000.00");
    await admin(`UPDATE auth.member SET role = 'viewer' WHERE "userId" = $1`, [other.id]);
    await expect(answerRequest(core, await shop.asUser(other.id), r.proposalId, "approve")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("R33 right: an alternate approves while it lasts, and the books keep their name", async () => {
    const shop = await makePkShop(), other = await alternate(shop), { core, r } = await request(shop, "2000.00");
    expect((await answerRequest(core, await shop.asUser(other.id), r.proposalId, "approve")).status).toBe("committed");
    expect((await admin("SELECT actor FROM door_records WHERE proposal_id = $1 AND kind = 'approval'", [r.proposalId]))[0]!.actor).toContain(other.id);
  });
});

describe("stopping a rule for one company", () => {
  it("a suspended rule posts nothing from the next request on, and only here", async () => {
    const core = testCore({ rules: ifAdmitted() }).core, [here, there] = [await makePkShop(), await makePkShop()];
    for (const s of [here, there]) for (const month of ["01", "02"]) { const r = await put(core, s, flour("9000.00", { date: `2026-${month}-10` })); if (r.status === "needs_approval") await agree(core, s, r); }
    await suspendRule(db, here.id, "operator:test", "rules/test.md", "the accountant asked");
    expect((await put(core, here, flour("9100.00"))).status).toBe("needs_approval");
    expect((await put(core, there, flour("9100.00"))).status).toBe("committed");
    await liftSuspension(db, here.id, "operator:test", "rules/test.md", "checked again");
    expect((await put(core, here, flour("9150.00", { date: "2026-03-20" }))).status).toBe("committed");
  });
});

describe("a company outside the pack", () => {
  it("it works as before, with its own reviewer and owner", async () => {
    const { makeShop } = await import("../support/seed.ts"), shop = await makeShop("Other Shop"), core = testCore().core;
    const r = await core.door.command(await shop.as("reviewer"), "post_entry", { date: "2026-03-10", memo: "Paper", counterparty: "Paper Barn", lines: [{ account: "6100", amount: "20.00", currency: "USD" }, { account: "1000", amount: "-20.00", currency: "USD" }] }, "outside-pack-1");
    expect(says(r)).not.toContain("(rule");
    expect((await answerRequest(core, await shop.as("owner"), r.status === "needs_approval" ? r.proposalId : "", "approve")).status).toBe("committed");
  });
});
