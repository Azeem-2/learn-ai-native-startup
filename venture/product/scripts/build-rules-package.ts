// Makes the generated parts of docs/LedgerDesk-Rules-v1.1 from the draft rules in ../ksor and the tests: one readable file,
// one machine-readable file, where each rule came from, which tests prove it, and a fingerprint of every file.
// It approves nothing, and it never fills in a commit: the founder commits, and then scripts/stamp-commit.ts checks the files against it.
//   node scripts/build-rules-package.ts
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const PACKAGE = new URL("../../docs/LedgerDesk-Rules-v1.1/", import.meta.url);
const RULES = new URL("../../ksor/knowledge/rules/", import.meta.url), TESTS = new URL("../test/accounting/", import.meta.url);
const text = (u: URL) => readFileSync(u, "utf8").replaceAll("\r\n", "\n"), json = (name: string) => JSON.parse(text(new URL(name, PACKAGE)));
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const cell = (s: string) => s.replaceAll("|", "\\|").replaceAll("\n", " ");

export interface Rule { id: string; file: string; title: string; body: string; meta: Record<string, any>; policy: object[]; sha256: string; right: string; stopped: string; enforced: string[]; sections: Record<string, string[]> }
export function rules(): Rule[] {
  return readdirSync(RULES).filter((f) => /^r\d\d-.*\.md$/.test(f)).sort().map((file) => {
    const raw = text(new URL(file, RULES)), body = raw.replace(/^---\n[\s\S]*?\n---\n+/, "").trim(), block = (kind: string) => { const m = new RegExp(`\`\`\`json ${kind}\n([\\s\\S]*?)\n\`\`\``).exec(body); return m ? JSON.parse(m[1]!) : null; };
    const parts = Object.fromEntries(body.split(/^## /m).slice(1).map((s) => { const [head, ...rest] = s.split("\n"); return [head!.trim(), rest.filter((l) => l.startsWith("- ")).map((l) => l.slice(2).trim())]; }));
    const says = (kind: string) => (parts["How it is tested"] ?? []).find((l) => l.startsWith(`**${kind}:**`))?.replace(`**${kind}:** `, "") ?? "";
    const { "How it is tested": _t, "Where the product enforces it": enforced = [], ...sections } = parts;
    return { id: block("rule").id, file, title: /^title: "Rule \d+: (.*)"$/m.exec(raw)![1]!, body, meta: block("rule"), policy: block("policy") ?? [], sha256: sha(raw), right: says("Right"), stopped: says("Stopped"), enforced, sections };
  });
}
export interface Proof { right: string[]; stopped: string[] }
/** Every test that names a rule, by what its title says: "R12 right" or "R12 stopped". The eighty cases prove both. */
export function proofs(): Map<string, Proof> {
  const out = new Map<string, Proof>(), add = (id: string, kind: keyof Proof, what: string) => { const p = out.get(id) ?? { right: [], stopped: [] }; if (!p[kind].includes(what)) p[kind].push(what); out.set(id, p); };
  for (const [name, label] of [["12-professional-cases.json", "case"], ["13-development-cases.json", "case"]] as const)
    for (const c of json(name).cases) for (const r of c.rules) { add(r, "right", `${label} ${c.id}`); add(r, "stopped", `${label} ${c.id}`); }
  for (const f of readdirSync(TESTS).filter((x) => x.endsWith(".test.ts")).sort())
    for (const line of text(new URL(f, TESTS)).split("\n")) for (const t of line.matchAll(/\bit\((["`])(.*?)\1/g))
      for (const m of t[2]!.matchAll(/((?:R\d\d )+)(right|stopped)/g)) for (const id of m[1]!.trim().split(" ")) add(id, m[2] as keyof Proof, f.replace(".test.ts", ""));
  return out;
}
/** Rules with no test of one kind. The build fails on any. */
export const untested = (rs = rules(), ps = proofs()) => rs.flatMap((r) => (["right", "stopped"] as const).filter((k) => !ps.get(r.id)?.[k].length).map((k) => `${r.id} ${k}`));

const DRAFT = "> **Draft. The accountant hasn't approved any of this.** It is made from the founder's summary of the accountant's answers (`provenance.md`). Made by `product/scripts/build-rules-package.ts`: change the source, not this file.";
export function generated(): Record<string, string> {
  const rs = rules(), ps = proofs(), t = json("03-thresholds.json"), law = json("08-legal-registry.json");
  const short = (xs: string[]) => (xs.length > 8 ? `${xs.slice(0, 8).join(", ")} and ${xs.length - 8} more` : xs.join(", "));
  return {
    "01-rules.md": `# The 44 accounting rules, draft ${t.version}\n\n${DRAFT}\n\nThe source of each rule is its own file in \`ksor/knowledge/rules/\`. That is also where the accountant approves it.\n\n${rs.map((r) => `- [Rule ${Number(r.id.slice(1))}: ${r.title}](#rule-${Number(r.id.slice(1))})`).join("\n")}\n\n${rs.map((r) => `---\n\n<a id="rule-${Number(r.id.slice(1))}"></a>\n\n${r.body.replace(/^\*\*Draft\. Not approved\.\*\*.*\n+/m, "").replace(/```json rule\n[\s\S]*?\n```\n+/, `*Fingerprint: \`${r.sha256}\`*\n\n`).replace(/^## /gm, "### ").replace(/^# .*\n+/m, "")}`.replace(`</a>\n\n`, `</a>\n\n## Rule ${Number(r.id.slice(1))}: ${r.title}\n\n`)).join("\n\n")}\n`,
    "02-rules.json": `${JSON.stringify({ version: t.version, status: "Draft. No rule is approved.", applies_to: t.applies_to, rules: rs.map((r) => ({ ...r.meta, title: r.title, document: `rules/${r.file}`, sha256: r.sha256, ...Object.fromEntries(Object.entries(r.sections).map(([k, v]) => [k.toLowerCase().replaceAll(" ", "_"), v])), enforced_by: r.enforced, policy_once_approved: r.policy })) }, null, 2)}\n`,
    "09-rule-to-source.md": `# Where each rule came from\n\n${DRAFT}\n\nThere is one source for every rule: the founder's written summary of 2026-12-14. The accountant's own papers aren't in this repository, and nobody here has seen them. "The answer" is what the founder says the accountant answered about the idea, and not an approval of this text. No law has been checked: ${law.laws.length} are listed in \`08-legal-registry.json\`, all unverified.\n\n| Rule | Title | Source | The answer, as reported | Limits it uses | Laws it names | File |\n| --- | --- | --- | --- | --- | --- | --- |\n${rs.map((r) => `| ${r.id} | ${cell(r.title)} | ${r.meta.source} | ${cell(r.meta.source_decision ?? "")} | ${(r.meta.thresholds ?? []).join(", ") || "none"} | ${(r.meta.legal_references ?? []).join(", ") || "none"} | \`${r.file}\` |`).join("\n")}\n`,
    "10-rule-to-test.md": `# Which tests prove each rule\n\n${DRAFT}\n\nEvery rule has at least one test of the right treatment and one that stops a wrong one. The tests use made-up books. They prove that the product does what the draft says. They don't prove that the draft is right: that is the accountant's decision.\n\n"Case P07" is in \`12-professional-cases.json\` and "case D21" is in \`13-development-cases.json\`, and both run from \`product/test/accounting/cases.test.ts\`. The other names are files in \`product/test/accounting/\`.\n\n| Rule | Title | The right treatment is tested in | A wrong one is stopped in | Where the product enforces it |\n| --- | --- | --- | --- | --- |\n${rs.map((r) => `| ${r.id} | ${cell(r.title)} | ${short(ps.get(r.id)?.right ?? []) || "**nothing yet**"} | ${short(ps.get(r.id)?.stopped ?? []) || "**nothing yet**"} | ${cell(r.enforced.join("; "))} |`).join("\n")}\n`,
  };
}
/** The parts people write or other scripts make. MANIFEST.json holds a fingerprint of each. */
export const PARTS = ["README.md", "01-rules.md", "02-rules.json", "03-thresholds.json", "04-chart-of-accounts.json", "05-authority.json", "06-closing-policy.md", "07-exception-policy.md", "08-legal-registry.json", "09-rule-to-source.md", "10-rule-to-test.md", "11-benchmark.md",
  "12-professional-cases.json", "13-development-cases.json", "14-pending-decisions.json", "15-pilot-acceptance.json", "16-approval-form.md", "17-change-log.md", "provenance.md", "benchmark/cases.json", "benchmark/answers.json"];
export function manifest(made = generated()) {
  const files = PARTS.map((name) => ({ file: name, sha256: existsSync(new URL(name, PACKAGE)) || made[name] ? sha(made[name] ?? text(new URL(name, PACKAGE))) : null })), drafts = rules().map((r) => ({ file: `ksor/knowledge/rules/${r.file}`, sha256: r.sha256 }));
  return { package: "LedgerDesk-Rules-v1.1", version: json("03-thresholds.json").version as string, status: "Draft. Not approved.", package_sha256: sha([...files, ...drafts].map((f) => `${f.sha256}  ${f.file}\n`).join("")),
    how_to_check: "Line endings are read as a single newline. The package fingerprint is the SHA-256 of every line \"sha256  file\" below, in this order.", commit: null as string | null, commit_note: "Not committed. Only the founder commits. Afterwards, node scripts/stamp-commit.ts prints the commit that holds exactly these files.", files, drafts };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const made = generated(), gaps = untested();
  for (const [name, body] of Object.entries(made)) writeFileSync(new URL(name, PACKAGE), body);
  const m = manifest(made), missing = m.files.filter((f) => !f.sha256).map((f) => f.file);
  writeFileSync(new URL("MANIFEST.json", PACKAGE), `${JSON.stringify(m, null, 2)}\n`);
  console.log(`${m.drafts.length} rules, ${m.files.length} parts, fingerprint ${m.package_sha256.slice(0, 16)}. Nothing is approved.`);
  if (missing.length || gaps.length) { console.error(`Missing parts: ${missing.join(", ") || "none"}. Rules with no test: ${gaps.join(", ") || "none"}.`); process.exit(1); }
}
