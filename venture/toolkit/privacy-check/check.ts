// Lists anything that looks personal in the files you are about to commit. Run it from anywhere in the repo:
//   node venture/toolkit/privacy-check/check.ts            fixed formats only: emails, phones, accounts, keys (fast)
//   node venture/toolkit/privacy-check/check.ts --names    also names and addresses, with the local model (slow, about 2 GB of memory)
//   add --all to read every file in venture/ instead of the staged ones
// It is a second look beside reading your diff, never instead of it: it misses things (docs/privacy-filter-eval.md).
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { detectFormats, type Span } from "../../product/src/privacy/detect.ts";

export type Read = (path: string) => string;
/** Values this repo uses on purpose: example domains, numbers kept for fiction and published test accounts. */
const MADE_UP = [/^[0 -]+$/, /@(?:[\w-]+\.)*example(?:\.(?:com|org|net))?$/i, /@[\w.-]+\.(?:test|example|invalid)$/i, /555[ .-]?\d{2,3}[ .-]?\d{2}/, /7700 ?900 ?\d{3}/, /^4(?:[ -]?1){15}$/, /^(?:DE89 ?3704|GB82 ?WEST|SE45 ?5000|PK36 ?SCBL)/];
const SKIP = /(?:^|\/)(?:node_modules|models)\/|package-lock\.json$|pnpm-lock\.yaml$|\.generated\.json$|\.lock\.json$|evals\/privacy\/cases\.txt$|docs\/privacy-filter-eval\.md$|\.(?:png|jpe?g|gif|webp|pdf|woff2?|ico)$/i;
export async function check(paths: string[], read: Read, detect: (text: string) => Promise<Pick<Span, "start" | "end" | "label">[]> = detectFormats) {
  const found: { path: string; line: number; label: string; value: string }[] = [];
  for (const path of paths.filter((p) => !SKIP.test(p))) {
    const text = read(path);
    if (text.includes("\0")) continue;
    for (const s of await detect(text)) {
      const value = text.slice(s.start, s.end);
      if (!MADE_UP.some((m) => m.test(value))) found.push({ path, line: text.slice(0, s.start).split("\n").length, label: s.label, value: value.length > 4 ? `${value.slice(0, 3)}…` : "…" }); // enough to find it, and no copy in your terminal's history
    }
  }
  return found;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const git = (...a: string[]) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 1e8 }), root = git("rev-parse", "--show-toplevel").trim(), all = process.argv.includes("--all");
  const paths = git(...(all ? ["-C", root, "ls-files", "-co", "--exclude-standard", "venture"] : ["-C", root, "diff", "--cached", "--name-only", "--diff-filter=ACMR"])).split("\n").filter(Boolean);
  const { readFileSync } = await import("node:fs"), read: Read = all ? (p) => readFileSync(`${root}/${p}`, "utf8") : (p) => git("-C", root, "show", `:${p}`);
  const found = await check(paths, read);
  if (process.argv.includes("--names")) { const { load } = await import("../../product/privacy-filter/detect.ts"), f = await load(); found.push(...(await check(paths, read, f.detect as never))); }
  for (const f of found) console.log(`${f.path}:${f.line}  ${f.label}  ${f.value}`);
  console.log(`${paths.length} files read, ${found.length} things to look at. Reading your own diff still comes first.`);
  process.exitCode = found.length ? 1 : 0;
}
