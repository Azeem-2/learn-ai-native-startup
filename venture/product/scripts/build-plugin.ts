// npm run build:plugin. Copies the shared skills this release ships into the plugin. They are the ones whose rules
// the expert admitted (see build-skills.ts), so the plugin can't carry anything the connector wouldn't serve.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { BuiltSkill } from "./build-skills.ts";

const OURS = ["close-status", "open-questions"], to = new URL("../../plugin/skills/", import.meta.url);
const { skills } = JSON.parse(readFileSync(new URL("../src/skills/shared.generated.json", import.meta.url), "utf8")) as { skills: BuiltSkill[] };
for (const d of existsSync(to) ? readdirSync(to) : []) if (!OURS.includes(d) && !skills.some((s) => s.name === d)) rmSync(new URL(`${d}/`, to), { recursive: true }); // withdrawn since the last build
for (const s of skills) {
  if (OURS.includes(s.name)) throw new Error(`${s.name} is the name of one of our commands.`);
  mkdirSync(new URL(`${s.name}/`, to), { recursive: true });
  writeFileSync(new URL(`${s.name}/SKILL.md`, to), `---\nname: ${s.name}\ndescription: ${JSON.stringify(s.description)}\nmetadata:\n  version: ${JSON.stringify(s.version)}\n---\n\n${s.body}\n`);
}
console.log(`The plugin carries ${OURS.length} commands and ${skills.length} shared skills.`);
