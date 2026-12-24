import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const rows = async (company?: string, query = "") =>
  (await (await exports.default.fetch(`http://x/rows${query}`, { headers: company ? { "x-test-company": company } : {} })).json()) as { company_id: string }[];

describe("the Worker", () => {
  it("says hello", async () => expect(await (await exports.default.fetch("http://x/hello")).text()).toContain("Hello"));
  it("keeps two companies' counters apart", async () => {
    const hit = async (c: string) => ((await (await exports.default.fetch(`http://x/count/${c}`)).json()) as { count: number }).count;
    expect([await hit("bakery"), await hit("bakery"), await hit("florist")]).toEqual([1, 2, 1]);
  });
});
describe("the wall between companies", () => {
  it("shows company A only its own rows", async () => {
    const seen = await rows("bakery");
    expect(seen).toHaveLength(2);
    expect(new Set(seen.map((r) => r.company_id))).toEqual(new Set(["bakery"]));
  });
  it("shows company A nothing when it asks for company B's rows", async () => expect(await rows("bakery", "?company=florist")).toEqual([]));
  it("shows nothing, not everything, when no company is set", async () => expect(await rows()).toEqual([]));
});
