// npm run build:skills. Ships a skill from venture/skills/shared/ only when every rule it teaches was admitted
// by the expert, in exactly the version it names:
//   metadata:
//     version: "1.0.0"
//     rules: categories/suppliers.md@<sha256> , limits.md@<sha256>
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { RuleDocument } from "../src/ksor/rules.ts";
import { readAdmitted } from "./build-rules.ts";

export interface BuiltSkill { name: string; description: string; version: string; body: string }
export function checkSkill(folder: string, text: string, admitted: Pick<RuleDocument, "document" | "version">[]): { skill: BuiltSkill } | { refused: string } {
  const [, head = "", body = ""] = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text) ?? [], field = (n: string) => new RegExp(`^\\s*${n}:\\s*"?(.+?)"?\\s*$`, "m").exec(head)?.[1] ?? "";
  const name = field("name"), description = field("description"), version = field("version"), rules = field("rules").split(",").map((r) => r.trim()).filter(Boolean);
  if (name !== folder || !/^[a-z0-9-]{1,64}$/.test(name) || !description || description.length > 1024 || !version || !body.trim()) return { refused: "it needs a name that matches its folder, a description, a version and instructions" };
  if (!rules.length) return { refused: "it names no approved rule, so nothing shows that the expert stands behind it" };
  const missing = rules.filter((r) => !admitted.some((d) => `${d.document}@${d.version}` === r));
  return missing.length ? { refused: `the expert hasn't admitted ${missing.join(", ")}` } : { skill: { name, description, version, body: body.trim() } };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const from = new URL("../../skills/shared/", import.meta.url), admitted = readAdmitted(new URL("../../ksor/", import.meta.url)).documents, skills: BuiltSkill[] = [];
  for (const folder of existsSync(from) ? readdirSync(from, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : []) {
    const r = checkSkill(folder, readFileSync(new URL(`${folder}/SKILL.md`, from), "utf8"), admitted);
    if ("skill" in r) skills.push(r.skill); else console.log(`Not shipped: ${folder}, because ${r.refused}.`);
  }
  writeFileSync(new URL("../src/skills/shared.generated.json", import.meta.url), `${JSON.stringify({ skills }, null, 2)}\n`);
  console.log(`${skills.length} shared skills ship with this build.`);
}
