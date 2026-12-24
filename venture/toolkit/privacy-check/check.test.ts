import { expect, it } from "vitest";
import { check } from "./check.ts";

const on = (files: Record<string, string>) => check(Object.keys(files), (p) => files[p]!);
const key = ["sk", "live", "a1b2c3d4e5f6g7h8"].join("_"); // put together here, so this file holds no key
it("says where a personal detail or a key is, without repeating it", async () => {
  const found = await on({ "notes.md": `one\nwrite to jo@realshop.io\n${key}` });
  expect(found).toEqual([{ path: "notes.md", line: 2, label: "PRIVATE_EMAIL", value: "jo@…" }, { path: "notes.md", line: 3, label: "SECRET", value: "sk_…" }]);
});
it("leaves made-up values and generated files alone", async () => {
  expect(await on({ "a.md": "maria@example.com, +1 415 555 0134", "node_modules/x.js": "jo@realshop.io", "package-lock.json": "jo@realshop.io", "b.bin": "\0jo@realshop.io" })).toEqual([]);
});
