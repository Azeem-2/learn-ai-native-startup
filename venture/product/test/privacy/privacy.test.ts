// Where personal data may go. Canaries are made-up values that must never turn up in a place they shouldn't.
import { describe, expect, it, vi } from "vitest";
import { keepExperience } from "../../src/learning/learning.ts";
import { both, detectFormats, filterService, settle } from "../../src/privacy/detect.ts";
import { ACTIONS, mask, protect, restore, type Action } from "../../src/privacy/privacy.ts";
import { addDocument, ingest } from "../../src/search/documents.ts";
import { closePass } from "../../src/workflows/close-steps.ts";
import { deleteExpired } from "../../src/ops/keep.ts";
import { namesAndFormats, PEOPLE } from "../support/fakes.ts";
import { testCore } from "../support/core.ts";
import { admin, db, makeShop } from "../support/seed.ts";

const CANARY = { person: PEOPLE[2]!, email: "canary.person@example.test", phone: "+15 550 100 2030", card: "4111 1111 1111 1111", iban: "GB82 WEST 1234 5698 7654 32", key: "sk_test_canarycanary123" };
const TEXT = `Call ${CANARY.person} on ${CANARY.phone} or write to ${CANARY.email}. Card ${CANARY.card}, account ${CANARY.iban}, key ${CANARY.key}.`;
const leaks = (text: string) => Object.entries(CANARY).filter(([, v]) => text.includes(v)).map(([k]) => k);
const using = (action: Action) => testCore({ privacy: { detect: namesAndFormats, actions: { ...ACTIONS, conversation: action } } });

describe("finding personal data", () => {
  it("finds the fixed formats by rule, and checks card and account numbers", async () => {
    const found = (await detectFormats(TEXT)).map((s) => s.label);
    expect(found).toEqual(["PRIVATE_PHONE", "PRIVATE_EMAIL", "ACCOUNT_NUMBER", "ACCOUNT_NUMBER", "SECRET"]);
    expect(leaks(await mask(namesAndFormats, TEXT))).toEqual([]);
  });
  it("leaves dates, amounts, codes and order numbers alone", async () => {
    for (const text of ["On 2026-03-10 we paid 1,234.50 USD to account 6100.", "Invoice 2026-000123 for 12 boxes at 4.25", "Order 4111111111111112 arrived", "Close the month 2026-03 by 10/04/2026"]) expect([text, await detectFormats(text)]).toEqual([text, []]);
  });
  it("joins spans that overlap, so no piece is left showing", () => {
    expect(settle([{ start: 5, end: 9, label: "SECRET", score: 1 }, { start: 0, end: 7, label: "PRIVATE_PERSON", score: 1 }, { start: 12, end: 14, label: "SECRET", score: 1 }])).toEqual([{ start: 0, end: 9, label: "PRIVATE_PERSON", score: 1 }, { start: 12, end: 14, label: "SECRET", score: 1 }]);
  });
  it("trusts the model's container only when its answer makes sense", async () => {
    const answer = (body: unknown, status = 200) => filterService({ fetch: async () => Response.json(body, { status }) })("some text");
    expect(await answer({ spans: [{ start: 0, end: 4, label: "PRIVATE_PERSON", score: 0.9 }, { start: 5, end: 9, label: "PRIVATE_PERSON", score: 0.2 }] })).toHaveLength(2);
    for (const [body, status] of [[{}, 200], [{ spans: [{ start: 0, end: 400, label: "PRIVATE_PERSON", score: 1 }] }, 200], [{ spans: [{ start: 0, end: 2, label: "OTHER", score: 1 }] }, 200], [{ spans: [] }, 503]] as const) await expect(answer(body, status)).rejects.toThrow();
  });
});

describe("what each flow does with it", () => {
  it("masks, refuses, or masks so that code can put it back", async () => {
    const shop = await makeShop(), masked = await protect(using("mask").core, shop.id, "conversation", TEXT);
    expect([leaks(masked.text), masked.map]).toEqual([[], null]);
    await expect(protect(using("refuse").core, shop.id, "conversation", TEXT)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const c = using("mask_and_restore"), r = await protect(c.core, shop.id, "conversation", `${TEXT} Thank ${CANARY.person}.`);
    expect(leaks(r.text)).toEqual([]);
    expect(r.text.match(/\[PRIVATE_PERSON_1\]/g)).toHaveLength(2); // the same person is the same placeholder
    expect(leaks(await restore(c.core, shop.id, r.map!, r.text))).toEqual(Object.keys(CANARY));
    expect(leaks(JSON.stringify(await admin("SELECT * FROM privacy_maps WHERE company_id = $1", [shop.id])))).toEqual([]); // the map is sealed
  });
  it("another company can't put the values back, and after a day nobody can", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), c = using("mask_and_restore"), r = await protect(c.core, a.id, "conversation", TEXT);
    expect(leaks(await restore(c.core, b.id, r.map!, r.text))).toEqual([]);
    await admin("UPDATE privacy_maps SET expires_at = now() - interval '1 second' WHERE company_id = $1", [a.id]);
    expect(leaks(await restore(c.core, a.id, r.map!, r.text))).toEqual([]);
    expect(await deleteExpired(db, a.id)).toEqual({ privacy_maps: 1 });
    expect(await admin("SELECT 1 FROM privacy_maps WHERE company_id = $1", [a.id])).toEqual([]);
  });
  it("fails closed: with no filter, nothing is sent on and the text isn't logged", async () => {
    const shop = await makeShop(), sent: string[] = [], logged: string[] = [], down = testCore({ embed: async (t) => { sent.push(...t); return []; }, privacy: { detect: both(namesAndFormats, async () => { throw new Error("the filter is down"); }), actions: ACTIONS } });
    const log = vi.spyOn(console, "error").mockImplementation((x) => void logged.push(String(x)));
    try {
      const { id } = await addDocument(down.core, await shop.as("owner"), { title: "Contract", text: TEXT });
      await expect(ingest(down.core, shop.id, id)).rejects.toMatchObject({ code: "UNAVAILABLE" });
      await expect(keepExperience(down.core, shop.id, { assignmentId: "a", worker: "closer", activity: "categorize", subject: "s", input: TEXT, output: "o", verdict: "corrected", source: "person", correlationId: "c" })).rejects.toMatchObject({ code: "UNAVAILABLE" });
    } finally { log.mockRestore(); }
    expect([sent, leaks(logged.join())]).toEqual([[], []]);
    expect(await admin("SELECT 1 FROM passages WHERE company_id = $1 UNION ALL SELECT 1 FROM experience WHERE company_id = $1", [shop.id])).toEqual([]);
  });
});

describe("the work itself", () => {
  it("the close posts with the real payee, because it runs on rules and no text leaves", async () => {
    const shop = await makeShop(), c = testCore();
    await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,'l1','2026-03-05','Paper Barn','-12.50','USD')", [shop.id]);
    await closePass(c.core, shop.id, "2026-03", "c");
    expect(await admin("SELECT counterparty FROM entries WHERE company_id = $1", [shop.id])).toEqual([{ counterparty: "Paper Barn" }]);
  });
});
