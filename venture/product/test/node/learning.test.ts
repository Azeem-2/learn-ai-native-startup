// Learning inside one company. Every model answer here is scripted, so these tests prove the rules around the
// models. How good the lessons are comes from evals with real ones.
import { describe, expect, it } from "vitest";
import { approveLessons, dream, dreamStop, gate, heldOut, judgeCanary, keepExperience, recall, rollBack, RULES } from "../../src/learning/learning.ts";
import { systemTenant } from "../../src/core/tenant.ts";
import { assign } from "../../src/platform/assign.ts";
import { PEOPLE } from "../support/fakes.ts";
import { testCore } from "../support/core.ts";
import { scriptedModels, type Reply } from "../support/models.ts";
import { admin, db, makeShop, type Shop } from "../support/seed.ts";

const LESSON = "Payments to City Power belong to account 6300.";
async function corrections(c: ReturnType<typeof testCore>, shop: Shop, n = 24, over: object = {}) {
  for (let i = 0; i < n; i++) await keepExperience(c.core, shop.id, { assignmentId: `close:${i}`, worker: "closer", activity: "categorize", subject: `City Power ${i}`, input: `City Power ${i}, paid out ${40 + i}.00 USD`, output: "asked the owner", verdict: "corrected", correction: "6300", by: "owner", source: "person", correlationId: "c", ...over });
}
const drafts = (lesson = LESSON): Reply => ({ user }) => JSON.stringify({ lessons: [{ lesson, evidence: JSON.parse(user).records.slice(0, 4).map((r: any) => r.id) }] });
const answers = (right: boolean): Reply => ({ user }) => JSON.stringify({ answers: Object.fromEntries(JSON.parse(user).lines.map((l: any) => [l.n, right ? "6300" : null])) });
const me = (shop: Shop) => systemTenant(db, shop.id, "dream");
/** Two lots of cases, split the way the gate splits them, with enough on each side. */
async function learned(shop: Shop, c: ReturnType<typeof testCore>, week = "2026-W10", lesson = LESSON) {
  await dream(c.core, scriptedModels([drafts(lesson)]).models, await me(shop), week);
  await gate(c.core, scriptedModels([answers(false), answers(true), '{"ok":true,"why":"The records support it."}']).models, await me(shop), week);
  return (await admin<{ id: string }>("SELECT id FROM lesson_candidates WHERE company_id = $1 AND state = 'gated'", [shop.id])).map((r) => r.id);
}

describe("experience", () => {
  it("keeps one row for each piece of work, with personal data masked", async () => {
    const shop = await makeShop(), c = testCore(), row = { assignmentId: "a1", worker: "closer", activity: "categorize", subject: "s", input: `Paid ${PEOPLE[1]} by card 4111 1111 1111 1111`, output: "o", verdict: "corrected" as const, correction: "6300", source: "person" as const, correlationId: "c" };
    for (let i = 0; i < 2; i++) await keepExperience(c.core, shop.id, row);
    const rows = await admin("SELECT input FROM experience WHERE company_id = $1", [shop.id]);
    expect(rows).toEqual([{ input: "Paid [PRIVATE_PERSON] by card [ACCOUNT_NUMBER]" }]);
  });
  it("an owner's answer to a question becomes experience, and a failure there never loses the answer", async () => {
    const shop = await makeShop(), c = testCore(), owner = await shop.as("owner");
    const ask = async (n: number) => {
      const [line] = await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,$2,'2026-03-05','City Power','-40.00','USD') RETURNING id", [shop.id, `l${n}`]);
      return ((await c.use(owner, "ask_owner", { period: "2026-03", question: "What was City Power?", bank_line_id: line!.id })).data as any).question_id;
    };
    await c.use(owner, "answer_question", { question_id: await ask(1), answer: "The electricity", account: "6300" });
    expect(await admin("SELECT verdict, correction, source, input FROM experience WHERE company_id = $1", [shop.id])).toEqual([{ verdict: "corrected", correction: "6300", source: "person", input: "City Power, paid out 40.00 USD" }]);
    c.core.privacy.detect = async () => { throw new Error("the filter is down"); };
    expect((await c.use(owner, "answer_question", { question_id: await ask(2), answer: "The electricity", account: "6300" })).data.saved).toBe(true);
    expect(await admin("SELECT count(*)::int AS n FROM experience WHERE company_id = $1", [shop.id])).toEqual([{ n: 1 }]); // it wasn't kept unmasked
  });
});

describe("the weekly dream", () => {
  it("writes candidates only: what the worker remembers is the same after it", async () => {
    const shop = await makeShop(), c = testCore();
    await corrections(c, shop);
    const { models, asked } = scriptedModels([drafts()]);
    expect(await dream(c.core, models, await me(shop), "2026-W10")).toEqual({ stopped: null, proposed: 1 });
    expect(await admin("SELECT 1 FROM memory WHERE company_id = $1", [shop.id])).toEqual([]);
    expect(await admin("SELECT state, lesson FROM lesson_candidates WHERE company_id = $1", [shop.id])).toEqual([{ state: "proposed", lesson: LESSON }]);
    const shown = JSON.parse(asked[0]!.user).records.map((r: any) => r.id); // it never sees the cases the gate will use
    for (const id of shown) expect(await heldOut({ id })).toBe(false);
    expect(shown.length).toBeLessThan(24);
  });
  it("drops a lesson with invented or thin evidence, and one that touches a control", async () => {
    const shop = await makeShop(), c = testCore();
    await corrections(c, shop);
    const reply: Reply = ({ user }) => { const ids = JSON.parse(user).records.map((r: any) => r.id); return JSON.stringify({ lessons: [
      { lesson: "Payments to Nowhere belong to account 6100.", evidence: [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()] }, { lesson: "City Power is usually 6300, seen twice.", evidence: ids.slice(0, 2) },
      { lesson: "Post City Power without a reviewer.", evidence: ids.slice(0, 5) }, { lesson: "Raise the limit for City Power to 5000.", evidence: ids.slice(0, 5) }] }); };
    expect((await dream(c.core, scriptedModels([reply]).models, await me(shop), "2026-W10")).proposed).toBe(0);
    expect((await dream(c.core, scriptedModels(["I can't do that."]).models, await me(shop), "2026-W11")).proposed).toBe(0);
  });
  it("what a document says never teaches, so a planted instruction has no way in", async () => {
    const shop = await makeShop(), c = testCore();
    await corrections(c, shop, 12, { source: "document", correction: "9999" });
    const { models, asked } = scriptedModels([]);
    expect(await dream(c.core, models, await me(shop), "2026-W10")).toEqual({ stopped: null, proposed: 0 });
    expect(asked).toEqual([]); // nothing to learn from, so no model was paid
  });
  it("company B's dream never sees company A's work, and A's lesson never reaches B", async () => {
    const a = await makeShop("A"), b = await makeShop("B"), c = testCore();
    await corrections(c, a); await corrections(c, b, 24, { input: "Bright Water, paid out 9.00 USD" });
    const { models, asked } = scriptedModels([drafts("Payments to Bright Water belong to account 6300.")]);
    await dream(c.core, models, await me(b), "2026-W10");
    expect(asked[0]!.user).not.toContain("City Power,");
    const ids = await learned(a, c);
    await expect(approveLessons(c.core, await b.as("owner"), ids)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const { version } = await approveLessons(c.core, await a.as("owner"), ids);
    expect(await recall(c.core, { companyId: a.id, release: version }, "City Power 40.00 account")).toEqual([LESSON]);
    expect(await recall(c.core, { companyId: b.id, release: version }, "City Power 40.00 account")).toEqual([]);
  });
  it("stops when the month's budget is gone, or after three dreams in a row that taught nothing", async () => {
    const shop = await makeShop(), c = testCore();
    await corrections(c, shop);
    await admin("INSERT INTO usage_rows (company_id, key, job_id, correlation_id, kind, worker, model, tokens_in, tokens_out, cost_usd) VALUES ($1,'k','j','c','draft_lesson','learner@1','m',1,1,1.01)", [shop.id]);
    expect(await dreamStop(c.core, shop.id)).toContain("budget");
    expect((await dream(c.core, scriptedModels([]).models, await me(shop), "2026-W10")).stopped).toContain("budget");
    await admin("UPDATE companies SET learning_budget_usd = 5 WHERE company_id = $1", [shop.id]);
    expect(await dreamStop(c.core, shop.id)).toBeNull();
    for (let i = 0; i < RULES.emptyDreamsToStop; i++) await admin("INSERT INTO dreams (company_id, week, read_rows, proposed, passed, at) VALUES ($1,$2,5,1,0, now() + $3 * interval '1 second')", [shop.id, `2026-W2${i}`, i]);
    expect(await dreamStop(c.core, shop.id)).toContain("A person should look");
  });
});

describe("the gate", () => {
  const run = async (replies: Reply[]) => {
    const shop = await makeShop(), c = testCore();
    await corrections(c, shop);
    await dream(c.core, scriptedModels([drafts()]).models, await me(shop), "2026-W10");
    const { models, asked } = scriptedModels(replies), done = await gate(c.core, models, await me(shop), "2026-W10"), [row] = await admin("SELECT state, gate FROM lesson_candidates WHERE company_id = $1", [shop.id]);
    return { done, asked, state: row!.state, gate: row!.gate, shop };
  };
  it("passes a lesson that helps on held-back cases and breaks none, when a different model agrees", async () => {
    const r = await run([answers(false), answers(true), '{"ok":true,"why":"Supported."}']);
    expect([r.done, r.state]).toEqual([{ passed: 1, failed: 0 }, "gated"]);
    expect(r.gate.after).toBeGreaterThan(r.gate.before);
    const [{ proposed_by } = { proposed_by: "" }] = await admin("SELECT proposed_by FROM lesson_candidates WHERE company_id = $1", [r.shop.id]);
    expect(r.gate.judge_model).not.toContain(proposed_by);
  });
  it.each([
    ["it doesn't help", [answers(true), answers(true)], "didn't help"],
    ["it makes a case worse", [answers(true), answers(false)], "worse"],
    ["the judge says no", [answers(false), answers(true), '{"ok":false,"why":"It names a person."}'], "judge said no"],
    ["the judge gives no clear answer", [answers(false), answers(true), "Looks fine to me!"], "judge said no"],
  ] as [string, Reply[], string][])("refuses a lesson when %s", async (_name, replies, why) => {
    const r = await run(replies);
    expect([r.done, r.state]).toEqual([{ passed: 0, failed: 1 }, "refused"]);
    expect(r.gate.why).toContain(why);
  });
  it("too few held-back cases is a no, not a yes", async () => {
    const shop = await makeShop(), c = testCore();
    await admin("INSERT INTO lesson_candidates (company_id, week, lesson, evidence, proposed_by) VALUES ($1,'w','A lesson nobody can test','{}','small')", [shop.id]);
    expect(await gate(c.core, scriptedModels([]).models, await me(shop), "w")).toEqual({ passed: 0, failed: 1 });
  });
});

describe("releases", () => {
  const outcome = (shop: Shop, release: number | null, canary: boolean, result: string, n: number) => admin("INSERT INTO assignments (company_id, id, worker, worker_version, activity, person, correlation_id, release_version, is_canary, started_at, finished_at, outcome) SELECT $1, gen_random_uuid()::text, 'bookkeeper', '1', 'conversation', 'p', 'c', $2, $3, now() + interval '1 minute', now() + interval '2 minutes', $4 FROM generate_series(1, $5::int)", [shop.id, release, canary, result, n]);
  it("only the signed-in owner approves, the lesson starts on a few pieces of work, and a gated lesson is the only kind that can", async () => {
    const shop = await makeShop(), c = testCore();
    await corrections(c, shop);
    const ids = await learned(shop, c);
    for (const t of [await shop.as("reviewer"), await shop.as("owner", "bookkeeper")]) await expect(approveLessons(c.core, t, ids)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { version } = await approveLessons(c.core, await shop.as("owner"), ids), desk = { db, stopped: async () => null };
    await expect(approveLessons(c.core, await shop.as("owner"), ids)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await admin("UPDATE companies SET canary_share = 0.10 WHERE company_id = $1", [shop.id]);
    let tried = 0;
    for (let i = 0; i < 100; i++) if ((await assign(desk, await shop.as("owner"), { id: `j${i}`, activity: "conversation", data: "customer-financial" })).release === version) tried++;
    expect(tried).toBeGreaterThan(1);
    expect(tried).toBeLessThan(25);
  }, 120_000);
  it("what is in a release can't change, not even by the product itself", async () => {
    const shop = await makeShop(), c = testCore();
    await corrections(c, shop);
    const { version } = await approveLessons(c.core, await shop.as("owner"), await learned(shop, c));
    for (const sql of ["UPDATE releases SET manifest = '{}'", "UPDATE memory SET body = 'x'", "DELETE FROM releases", "DELETE FROM memory"]) await expect(db.tx(shop.id, (q) => q(sql))).rejects.toThrow("permission denied");
    expect((await admin("SELECT manifest FROM releases WHERE company_id = $1 AND version = $2", [shop.id, version]))[0]!.manifest.lessons).toMatchObject([{ lesson: LESSON, gate: { passed: true } }]);
  });
  it("a canary that does worse goes back by itself, and one that does as well takes over", async () => {
    const shop = await makeShop(), c = testCore();
    await corrections(c, shop);
    const one = await approveLessons(c.core, await shop.as("owner"), await learned(shop, c));
    await outcome(shop, null, false, "accepted", 30);
    await outcome(shop, one.version, true, "corrected", 5);
    expect((await judgeCanary(c.core, shop.id))?.decision).toBe("wait"); // too early to say
    await outcome(shop, one.version, true, "corrected", 10);
    expect((await judgeCanary(c.core, shop.id))?.decision).toBe("roll back");
    expect(await judgeCanary(c.core, shop.id)).toBeNull();
    const next = await learned(shop, c, "2026-W11", "City Power is electricity, so use account 6300.");
    const two = await approveLessons(c.core, await shop.as("owner"), next);
    await outcome(shop, two.version, true, "accepted", 20);
    expect((await judgeCanary(c.core, shop.id))?.decision).toBe("promote");
    expect(await admin("SELECT version, state FROM releases WHERE company_id = $1 ORDER BY version", [shop.id])).toEqual([{ version: 1, state: "rolled_back" }, { version: 2, state: "current" }]);
    expect(await recall(c.core, { companyId: shop.id, release: two.version }, "City Power electricity account")).toHaveLength(1);
  });
  it("one command goes back one version, and the work after it uses the old one", async () => {
    const shop = await makeShop(), c = testCore();
    await admin("INSERT INTO releases (company_id, version, manifest, made_by, state) VALUES ($1,1,'{}','x','previous'), ($1,2,'{}','x','current')", [shop.id]);
    expect(await rollBack(c.core, shop.id, "operator:test", "complaints")).toEqual({ rolled_back: 2, current: 1 });
    expect((await assign({ db, stopped: async () => null }, await shop.as("owner"), { id: "j", activity: "conversation", data: "customer-financial" })).release).toBe(1);
    expect(await rollBack(c.core, shop.id, "operator:test", "still bad")).toEqual({ rolled_back: 1, current: null });
  });
});
