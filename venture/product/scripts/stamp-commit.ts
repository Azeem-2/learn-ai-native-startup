// After the founder commits: says which commit holds exactly these rules, so the accountant approves one exact version.
// It only reads. The founder copies the answer into the approval form, outside this repository.
//   node scripts/stamp-commit.ts
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { manifest, PACKAGE, PARTS, rules } from "./build-rules-package.ts";

export function committed(): { version: string; commit: string; package_sha256: string } {
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", cwd: fileURLToPath(new URL("..", import.meta.url)) }).trim();
  const kept = JSON.parse(readFileSync(new URL("MANIFEST.json", PACKAGE), "utf8")), now = manifest();
  if (kept.package_sha256 !== now.package_sha256) throw new Error("The files have changed since MANIFEST.json was made. Run npm run build:rules-package, check it, and commit again.");
  const paths = [...PARTS.map((p) => `../docs/LedgerDesk-Rules-v1.1/${p}`), "../docs/LedgerDesk-Rules-v1.1/MANIFEST.json", ...rules().map((r) => `../ksor/knowledge/rules/${r.file}`)];
  if (git("status", "--porcelain", "--", ...paths)) throw new Error("These rules aren't committed yet, so there is no commit to name. The founder commits them first.");
  return { version: now.version, commit: git("log", "-1", "--format=%H", "--", ...paths), package_sha256: now.package_sha256 };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { const c = committed(); console.log(`Rules version: ${c.version}\nCommit: ${c.commit}\nFingerprint: ${c.package_sha256}`); }
  catch (e) { console.error((e as Error).message); process.exit(1); }
}
