// The plugin's own files: commands that name real tools, no secret, and nothing that does paid work by itself.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { expect, it } from "vitest";
import { TOOLS } from "../../src/tools/index.ts";

const root = new URL("../../../plugin/", import.meta.url), files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => statSync(new URL(f.replaceAll("\\", "/"), root)).isFile()).map((f) => f.replaceAll("\\", "/")), read = (f: string) => readFileSync(new URL(f, root), "utf8");
it("carries only text, and no code that could do the work without the connector", () => {
  for (const f of files) expect(f).toMatch(/\.(?:md|json)$/);
  for (const f of files) expect(read(f)).not.toMatch(/Bearer |ldk_|sk_(?:live|test)_|api[_-]?key\s*[:=]/i);
  expect(Object.keys(JSON.parse(read(".mcp.json")).mcpServers)).toEqual(["ledger-desk"]);
  expect(JSON.parse(read(".claude-plugin/plugin.json"))).not.toHaveProperty("hooks");
});
it("its commands name tools that exist, and never an approval", () => {
  const known = new Set<string>(TOOLS.map((t) => t.name));
  for (const f of files.filter((x) => x.endsWith("SKILL.md"))) {
    const named = [...read(f).matchAll(/`([a-z]+_[a-z_]+)`/g)].map((m) => m[1]!);
    expect(named.length, f).toBeGreaterThan(0);
    for (const n of named) expect(known, `${f}: ${n}`).toContain(n);
    expect(named).not.toContain("answer_request");
  }
});
it("its version and its changelog agree", () => expect(read("CHANGELOG.md")).toContain(`## ${JSON.parse(read(".claude-plugin/plugin.json")).version}`));
