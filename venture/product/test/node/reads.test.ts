// What AI apps read is counted for the owner, and told once a week. Never what it was.
import { describe, expect, it } from "vitest";
import { settingsView } from "../../src/api/settings.ts";
import { countRead, weekOfReads } from "../../src/mcp/reads.ts";
import { testCore } from "../support/core.ts";
import { admin, makeShop, type Shop } from "../support/seed.ts";

const { core } = testCore();
const read = async (shop: Shop, role: "owner" | "reviewer" | "viewer", times: number, daysAgo: number) => {
  const t = await shop.as(role, "ai-app", "mcp");
  for (let i = 0; i < times; i++) await countRead(core, t);
  await admin("UPDATE app_reads SET day = current_date - $3::int WHERE company_id = $1 AND user_id = $2 AND day = current_date", [shop.id, shop.people[role], daysAgo]);
};

describe("the weekly summary of what AI apps read", () => {
  it("counts by person, goes to the owners once, and waits a week", async () => {
    const shop = await makeShop(), other = await makeShop("Other");
    await read(shop, "viewer", 3, 2); await read(shop, "viewer", 2, 1); await read(shop, "reviewer", 1, 1); await read(other, "viewer", 9, 1);
    await read(shop, "viewer", 1, 0); // today isn't over
    const w = await weekOfReads(core, shop.id);
    expect(w!.owners).toEqual([`${shop.people.owner}@example.test`]);
    expect(w!.text).toContain(`- ${shop.people.viewer}: 5 times\n- ${shop.people.reviewer}: 1 times`);
    expect(w!.text).not.toContain("9 times");
    expect(await weekOfReads(core, shop.id)).toBeNull();
    await admin("UPDATE app_reads SET day = current_date - 4 WHERE company_id = $1 AND day = current_date", [shop.id]);
    expect(await weekOfReads(core, shop.id)).toBeNull(); // told a moment ago
    await admin("UPDATE app_reads SET told_at = now() - interval '7 days' WHERE company_id = $1 AND told_at IS NOT NULL", [shop.id]);
    expect((await weekOfReads(core, shop.id))!.text).toContain("1 times");
  });
  it("owners see it in the settings, and nobody who read nothing is there", async () => {
    const shop = await makeShop();
    await read(shop, "reviewer", 4, 3);
    expect((await settingsView(core, await shop.as("owner"))).reads).toMatchObject([{ name: shop.people.reviewer, reads: 4 }]);
  });
});
