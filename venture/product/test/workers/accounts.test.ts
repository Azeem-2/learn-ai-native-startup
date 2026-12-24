// The accountant's side of the site and the operator's routes for it, in the real Workers runtime. Made-up companies.
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { admin, makePkShop, put, type PkShop } from "../support/pack.ts";
import { makeShop } from "../support/seed.ts";
import { core, send, signIn, visit } from "./support.ts";

const KEY = { authorization: `Bearer ${env.OPS_KEY}`, "x-operator": "founder" };
const op = async (path: string, body?: object, headers: Record<string, string> = KEY) => { const r = await (body ? send(`/ops/${path}`, body, { headers }) : visit(`/ops/${path}`, { headers })); return { status: r.status, body: await r.json<any>() }; };

describe("the month's accounts on the site", () => {
  let shop: PkShop, partner: { cookie: string }, owner: { cookie: string };
  beforeAll(async () => { shop = await makePkShop(); partner = { cookie: await signIn(shop, "reviewer") }; owner = { cookie: await signIn(shop, "owner") }; });
  const look = async (who: { cookie?: string }, month = "2026-03") => { const r = await visit(`/accounts?period=${month}`, who); return { status: r.status, text: await r.text() }; };

  it("shows the owner the checks with no forms, and the accountant the forms", async () => {
    const [a, b] = [await look(owner), await look(partner)];
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.text).toContain("Before it can close");
    expect(a.text).not.toContain("Your checks");
    expect(b.text).toContain('id="form-check-12"');
    expect(b.text).not.toContain('id="form-check-6"'); // the product works that one out
  });
  it("R34 stopped: a viewer, and someone with no sign-in, get nothing", async () => {
    expect((await look({ cookie: await signIn(shop, "viewer") })).status).toBe(403);
    expect((await look({})).text).not.toContain("Before it can close");
  });
  it("the accountant's check is saved, and the owner's is refused", async () => {
    const body = { period: "2026-03", control: 12, state: "confirmed", note: "Looked at the cash list", figures: {} };
    expect((await send("/api/accounts/check", body, owner)).status).toBe(403);
    expect((await send("/api/accounts/check", body, partner)).status).toBe(200);
    expect((await look(owner)).text).toContain("Looked at the cash list");
    expect((await send("/api/accounts/check", { ...body, control: 99 }, partner)).status).toBe(400);
    expect((await send("/api/accounts/nothing", {}, partner)).status).toBe(404);
  });
  it("what a person typed can't become part of the page", async () => {
    await send("/api/accounts/point", { period: "2026-03", rule: "R31", what: "<script>alert(1)</script>", amount: null, confidential: false }, partner);
    const { text } = await look(owner);
    expect(text).not.toContain("<script>alert(1)");
    expect(text).toContain("&#60;script&#62;");
  });
  it("R34 stopped: a company that doesn't use the rules has no such page", async () => {
    const other = await makeShop();
    expect((await look({ cookie: await signIn(other, "owner") })).status).toBe(404);
  });
  it("the owner can't approve on the home page, and is told who does", async () => {
    await put(core(), shop, { date: "2026-03-10", who: "Metro Flour", memo: "Flour", lines: [["5015", "500.00"], ["1030", "-500.00"]] }, {}, "reviewer");
    const text = await (await visit("/app", owner)).text();
    expect(text).toContain("The accountant answers this");
    expect(text).not.toContain('data-answer="approve"');
  });
});

describe("the operator's routes for the accountant", () => {
  it("R33 right: the operator writes down an authority, sees it, and ends it. Each is in the audit log", async () => {
    const shop = await makePkShop({ partner: false }), path = `companies/${shop.id}/authorities`, x = { user_id: shop.people.reviewer, kind: "partner", may_lock: true, evidence_ref: "letter 1", reason: "signed letter seen" };
    expect((await op(path, x, {})).status).toBe(401);
    expect((await op(path, { ...x, user_id: shop.people.owner })).status).toBe(400);
    expect((await op(path, { ...x, evidence_ref: "a@example.test" })).status).toBe(400);
    const made = await op(path, x);
    expect(made.status).toBe(200);
    expect((await op(path)).body.authorities).toEqual([expect.objectContaining({ id: made.body.id, kind: "partner", evidence_ref: "letter 1" })]);
    expect((await op(`${path}/${made.body.id}`, { reason: "left the firm" })).status).toBe(200);
    expect((await shop.as("reviewer")).authority).toBeNull();
    expect((await admin("SELECT action FROM audit_log WHERE company_id = $1 ORDER BY at", [shop.id])).map((r) => r.action)).toEqual(["authority.granted", "authority.ended"]);
  });
  it("the operator stops one rule for one company, and lifts it", async () => {
    const shop = await makePkShop(), path = `companies/${shop.id}/rule-suspensions`, document = "rules/r01-purchases.md";
    expect((await op(path, { action: "suspend", document, reason: "the accountant asked" })).status).toBe(200);
    expect((await shop.as("owner")).suspended).toEqual([document]);
    expect((await op(path, { action: "lift", document, reason: "checked again" })).status).toBe(200);
    expect((await shop.as("owner")).suspended).toEqual([]);
    expect((await op(path, { action: "lift", document, reason: "checked again" })).status).toBe(404);
  });
  it("R09 right: a second bank account gets its own code, and no other kind of account can be added here", async () => {
    const shop = await makePkShop(), path = `companies/${shop.id}/bank-accounts`;
    expect((await op(path, { code: "1031", name: "Second bank", reason: "the owner opened it" })).status).toBe(200);
    expect(await admin("SELECT name, kind, bank FROM accounts WHERE company_id = $1 AND code = '1031'", [shop.id])).toEqual([{ name: "Second bank", kind: "asset", bank: true }]);
    expect((await op(path, { code: "1031", name: "Again", reason: "the owner opened it" })).status).toBe(409);
    expect((await op(path, { code: "4010", name: "Sales", reason: "the owner opened it" })).status).toBe(400);
  });
});

describe("a new company", () => {
  it("a shop in Pakistan says what it is, and gets the accountant's accounts", async () => {
    const shop = await makeShop(), who = { cookie: await signIn(shop, "owner") }, x = { name: "New Bakery", currency: "PKR", country: "PK" };
    const asked = await send("/api/companies", x, who);
    expect([asked.status, (await asked.json<any>()).message]).toEqual([400, expect.stringContaining("how the business is registered")]);
    const made = await send("/api/companies", { ...x, entity_type: "partnership", business_type: "bakery" }, who), { id } = await made.json<any>();
    expect(await admin("SELECT rule_pack, entity_type, business_type FROM companies WHERE company_id = $1", [id])).toEqual([{ rule_pack: "pk-1.1", entity_type: "partnership", business_type: "bakery" }]);
    expect((await admin("SELECT code FROM accounts WHERE company_id = $1 AND code IN ('3011','1030','1000') ORDER BY code", [id])).map((a) => a.code)).toEqual(["1030", "3011"]);
  });
  it("any other company is set up as before", async () => {
    const shop = await makeShop(), r = await send("/api/companies", { name: "Elsewhere", currency: "USD", country: "PK" }, { cookie: await signIn(shop, "owner") }), { id } = await r.json<any>();
    expect(await admin("SELECT rule_pack FROM companies WHERE company_id = $1", [id])).toEqual([{ rule_pack: null }]);
  });
});
