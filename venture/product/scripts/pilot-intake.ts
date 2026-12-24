// What may come into the pilot's folder, and in what state. The folder is outside this repository, always.
// It finds numbers that point to a person, and can put the same token in place of the same detail everywhere.
// It can't recognise a name: a person lists those in names.txt, and reads every file before it is used.
//   node scripts/pilot-intake.ts <the pilot folder> check dev|blind   says what it found, by file and line, and never the detail itself
//   node scripts/pilot-intake.ts <the pilot folder> clean dev|blind   also writes cleaned copies beside them
//   node scripts/pilot-intake.ts <the pilot folder> freeze            writes down the committed rules the blind month will test
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { extname, join, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { manifest } from "./build-rules-package.ts";
import { committed } from "./stamp-commit.ts";

// In this order: what looks like two kinds counts as the first
const KINDS: [string, RegExp][] = [
  ["email", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g], ["iban", /\bPK\d{2}[ ]?[A-Z]{4}(?:[ ]?\d){16}\b/gi], ["phone", /(?<![\w-])(?:\+92|0092|0)[ -]?3\d{2}[ -]?\d{7}(?!\d)/g],
  ["cnic", /(?<![\w-])\d{5}[ -]?\d{7}[ -]?\d(?![\w])/g], ["ntn", /(?<![\w-])\d{7}-\d(?![\w-])/g], ["account", /(?<![\w.-])\d{10,24}(?![\w.])/g],
];
const plain = (kind: string, v: string) => (kind === "phone" ? v.replace(/\D/g, "").replace(/^(0092|92|0)/, "") : kind === "email" ? v.toLowerCase() : v.replace(/[\s-]/g, "").toUpperCase());
/** What kind of detail, and on which line. Never the detail. */
export function personal(text: string): { kind: string; line: number }[] {
  return text.split(/\r?\n/).flatMap((row, i) => { let left = row; return KINDS.flatMap(([kind, is]) => { const n = left.match(is)?.length ?? 0; left = left.replace(is, " "); return Array.from({ length: n }, () => ({ kind, line: i + 1 })); }); });
}
export async function cleaned(text: string, key: string, names: string[] = []): Promise<string> {
  const token = (kind: string, v: string) => `${kind}-${createHmac("sha256", key).update(`${kind}:${plain(kind, v)}`).digest("hex").slice(0, 10)}`;
  let out = KINDS.reduce((s, [kind, is]) => s.replace(is, (v) => token(kind, v)), text);
  for (const name of [...names].sort((a, b) => b.length - a.length)) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu"), (v) => token("name", v));
  return out;
}

const ROOT = realpathSync(fileURLToPath(new URL("../../../", import.meta.url)));
export function whereIs(folder: string): string {
  const at = realpathSync(folder), from = relative(ROOT, at);
  if (!from || (!from.startsWith("..") && !isAbsolute(from))) throw new Error("Keep the pilot's files outside the repository. This folder is inside it.");
  return at;
}
export type Frozen = { package_sha256: string; commit: string } | null;
export function openSet(set: "dev" | "blind", frozen: Frozen, now: string): string {
  if (set === "dev") return "dev-2026-10";
  if (!frozen) throw new Error("The blind month stays closed. Freeze the rules first, and only then ask the accountant for it.");
  if (!/^[0-9a-f]{40}$/.test(frozen.commit)) throw new Error("The frozen rules name no commit, so nobody could check them later.");
  if (frozen.package_sha256 !== now) throw new Error("The rules have changed since they were frozen. This month would no longer be a blind test of them.");
  return "blind-2026-11";
}
/** The folder of one month's files, if it may be opened now. */
export function opened(folder: string, set: "dev" | "blind"): string {
  const at = whereIs(folder), file = join(at, "frozen.json");
  return join(at, openSet(set, existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Frozen) : null, manifest().package_sha256));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [, , folder, what, set] = process.argv;
  if (!folder || !(what === "freeze" || ((what === "check" || what === "clean") && (set === "dev" || set === "blind")))) throw new Error("Use: node scripts/pilot-intake.ts <folder> check|clean dev|blind, or <folder> freeze");
  const at = whereIs(folder);
  if (what === "freeze") {
    const file = join(at, "frozen.json"), c = committed();
    if (existsSync(file)) throw new Error("The rules are frozen already. A second freeze would hide that they changed, so a person must decide what to do.");
    writeFileSync(file, `${JSON.stringify({ ...c, frozen_at: new Date().toISOString() }, null, 2)}\n`);
    console.log(`Frozen: version ${c.version}, commit ${c.commit}.`);
  } else {
    const from = opened(folder, set as "dev" | "blind"), list = (name: string) => (existsSync(join(at, name)) ? readFileSync(join(at, name), "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : []), key = join(at, "token-key.txt");
    if (what === "clean" && !existsSync(key)) writeFileSync(key, randomBytes(32).toString("hex"));
    let found = 0, unread = 0;
    for (const f of readdirSync(from, { withFileTypes: true }).filter((x) => x.isFile())) {
      if (![".csv", ".txt", ".ofx", ".json"].includes(extname(f.name).toLowerCase())) { unread++; console.log(`${f.name}: a person must look at this one. The program can't read it.`); continue; }
      const text = readFileSync(join(from, f.name), "utf8"), hits = personal(text);
      found += hits.length;
      for (const h of hits) console.log(`${f.name}, line ${h.line}: ${h.kind}`);
      if (what === "clean") { mkdirSync(join(from, "cleaned"), { recursive: true }); writeFileSync(join(from, "cleaned", f.name), await cleaned(text, readFileSync(key, "utf8").trim(), list("names.txt"))); }
    }
    console.log(`${found} details found${what === "clean" ? ", and replaced in the copies" : ""}. ${unread} files a person must check. This program doesn't recognise names: read every file yourself.`);
  }
}
