// Copies the rules `ksor build` admitted into the product, with each one's document and version.
// A draft, or a file changed after it was admitted, never gets in.   node scripts/build-rules.ts
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RuleSet } from "../src/ksor/rules.ts";

export function readAdmitted(record: URL): RuleSet {
  const lock = JSON.parse(readFileSync(new URL("build.lock.json", record), "utf8")) as { build_id: string; documents: { path: string; sha256: string; status: string; admitted: unknown[] }[] };
  const documents = lock.documents.filter((d) => d.admitted.length > 0).map((d) => {
    const raw = readFileSync(new URL(`knowledge/${d.path}`, record));
    if (createHash("sha256").update(raw).digest("hex") !== d.sha256) throw new Error(`${d.path} changed after it was admitted. Run ksor build again.`);
    const text = raw.toString("utf8");
    const policies = [...text.matchAll(/```json policy\r?\n([\s\S]*?)```/g)].flatMap((m) => JSON.parse(m[1]!) as unknown[]);
    return { document: d.path, version: d.sha256, title: /^title:\s*(.+)$/m.exec(text)?.[1] ?? d.path, text: text.replace(/^---[\s\S]*?---\s*/, ""), policies };
  });
  return RuleSet.parse({ synthetic: false, built_from: lock.build_id, documents });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const set = readAdmitted(new URL("../../ksor/", import.meta.url));
  writeFileSync(new URL("../src/ksor/rules.generated.json", import.meta.url), `${JSON.stringify(set, null, 2)}\n`);
  console.log(`${set.documents.length} admitted rule documents. ${set.documents.length ? "" : "The worker will ask a person about everything until the expert admits some."}`);
}
