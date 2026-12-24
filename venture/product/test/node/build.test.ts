// What a release may carry: admitted rules, skills that rest on them, and an API document that matches the code.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { policy } from "../../scripts/build-policy.ts";
import { generated, manifest, PACKAGE, untested } from "../../scripts/build-rules-package.ts";
import { checkSkill } from "../../scripts/build-skills.ts";
import { readAdmitted } from "../../scripts/build-rules.ts";
import { indexRules } from "../../scripts/index-rules.ts";
import { openApi } from "../../src/api/v1.ts";
import { searchRules } from "../../src/search/search.ts";
import { wordEmbed } from "../support/fakes.ts";
import { admin, db, makeShop, syntheticRules } from "../support/seed.ts";

const rule = (document: string, text: string, v: string) => ({ document, version: v.repeat(64), title: document, text, policies: [] });
const index = (docs: ReturnType<typeof rule>[]) => db.lookup(async () => 0).then(() => indexRules(adminRun(), wordEmbed, docs));
/** One connection that is an administrator, as the indexing script's own login is. */
function adminRun() { const queue: string[] = []; let values: unknown[][] = []; return async (sql: string, v: unknown[] = []) => {
  // The test database is one session, so the steps are sent together, as one transaction
  queue.push(sql); values.push(v);
  if (sql !== "COMMIT") return;
  for (const [i, s] of queue.entries()) if (!["BEGIN", "COMMIT"].includes(s) && !s.startsWith("SET LOCAL")) await admin(s, values[i]);
  queue.length = 0; values = [];
}; }

describe("the rules in search", () => {
  it("finds an admitted rule with its version, and never a draft or a withdrawn version", async () => {
    const t = await (await makeShop()).as("viewer"), old = rule("late.md", "Late fees are charged after thirty days", "a"), now = rule("late.md", "Late fees are charged after sixty days", "b");
    await index([old]);
    const current = [{ document: now.document, version: now.version }];
    expect(await searchRules(wordEmbed, db, t, "late fees charged after thirty days", current)).toEqual([]); // the old text is still indexed, and is never cited
    expect(await index([now])).toBe(1);
    expect(await searchRules(wordEmbed, db, t, "late fees charged after sixty days", current)).toMatchObject([{ document: "late.md", version: now.version }]);
    const draft = rule("draft.md", "Bonuses are never a business cost", "c"); // in the record, not admitted, so build-rules never hands it over
    expect(await searchRules(wordEmbed, db, t, draft.text, current)).toEqual([]);
    await index([]);
  });
  it("the real record has no admitted rule yet, so the product ships with none", () => {
    expect(readAdmitted(new URL("../../../ksor/", import.meta.url)).documents).toEqual([]);
  });
});
describe("shared skills", () => {
  const skill = (rules: string, name = "monthly-close") => `---\nname: ${name}\ndescription: How a month is closed.\nmetadata:\n  version: "1.0.0"\n  rules: ${rules}\n---\n\n# Close a month\n`;
  const [doc] = syntheticRules.set.documents, admitted = [doc!];
  it("ship only when the expert admitted every rule they teach, in that exact version", () => {
    expect(checkSkill("monthly-close", skill(`${doc!.document}@${doc!.version}`), admitted)).toMatchObject({ skill: { name: "monthly-close", version: "1.0.0" } });
    for (const text of [skill(""), skill(`${doc!.document}@${"f".repeat(64)}`), skill(`other.md@${doc!.version}`), skill(`${doc!.document}@${doc!.version}`, "another-name"), "no front matter"])
      expect(checkSkill("monthly-close", text, admitted)).toHaveProperty("refused");
  });
});
it("openapi.json matches the code. If this fails, run npm run build:openapi", () => {
  expect(JSON.parse(readFileSync(new URL("../../openapi.json", import.meta.url), "utf8"))).toEqual(JSON.parse(JSON.stringify(openApi("https://your-address.example"))));
});
describe("the draft rules the accountant will read", () => {
  const kept = (name: string, from = PACKAGE) => readFileSync(new URL(name, from), "utf8").replaceAll("\r\n", "\n");
  it("the product's limits and accounts are the draft's. If this fails, run npm run build:policy", () => {
    expect(JSON.parse(kept("../../src/accounting/policy.generated.json", new URL(import.meta.url)))).toEqual(JSON.parse(JSON.stringify(policy())));
  });
  it("the package matches the rules and the tests. If this fails, run npm run build:rules-package", () => {
    const made = generated();
    for (const [name, body] of Object.entries(made)) expect(kept(name) === body, name).toBe(true);
    expect(JSON.parse(kept("MANIFEST.json"))).toEqual(manifest(made));
  });
  it("has all 44 rules, each with a test that it works and a test that it stops something", () => {
    expect(JSON.parse(kept("02-rules.json")).rules.map((r: { id: string }) => r.id)).toEqual(Array.from({ length: 44 }, (_, i) => `R${String(i + 1).padStart(2, "0")}`));
    expect(untested()).toEqual([]);
  });
  it("claims no approval, no commit and no signature", () => {
    const m = JSON.parse(kept("MANIFEST.json")), rules = JSON.parse(kept("02-rules.json")).rules;
    expect([m.commit, m.files.some((f: { sha256: string | null }) => !f.sha256)]).toEqual([null, false]);
    for (const r of rules) expect([r.status, r.effective_from, r.approval_evidence]).toEqual(["draft", null, null]);
    expect(kept("16-approval-form.md")).toMatch(/\| Commit \| \|/);
  });
});
