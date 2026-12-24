// The rehearsal of step 45: every AI app is shut out of one company, and its month is still closed on our own site.
import { beforeEach, expect, it, vi } from "vitest";
import { admin, makeShop } from "../support/seed.ts";
import { raw, token } from "./connect.ts";
import { script } from "./main.ts";
import { bankLine, core, send, signIn, visit } from "./support.ts";

beforeEach(() => { script.steps = []; script.seen = []; });
it("with AI apps switched off, a company closes its month and takes its books, on our site alone", async () => {
  const shop = await makeShop(), month = "2026-03", app = await token(shop, "owner"), owner = await signIn(shop, "owner"), reviewer = await signIn(shop, "reviewer");
  expect((await raw(app, "tools/list", {})).status).toBe(200);
  expect((await send("/api/settings/company", { ai_app_role: "nobody", country: "PK", auto_close: false, learning_budget_usd: 1 }, { cookie: owner })).status).toBe(200);
  expect((await raw(app, "tools/list", {})).status).toBe(403); // the platform is gone

  await core().door.command(await shop.as("owner"), "import_bank_lines", { lines: [bankLine("b1", "Paper Barn", "-42.50"), bankLine("b2", "Corner Property", "-900.00")] }, `import-${shop.id}`);
  expect((await send("/api/v1/closes", { period: month }, { cookie: owner, headers: { "idempotency-key": "cut-off-rehearsal" } })).status).toBeLessThan(300);
  for (const operation of ["post_entry", "close_period"]) {
    const waiting = () => admin("SELECT id FROM proposals WHERE company_id = $1 AND state = 'PENDING_APPROVAL' AND operation = $2", [shop.id, operation]);
    await vi.waitUntil(async () => (await waiting()).length === 1, { timeout: 30_000, interval: 250 });
    const [request] = await waiting();
    expect((await send(`/api/v1/requests/${request!.id}/answer`, { decision: "approve", reason: "" }, { cookie: reviewer })).status).toBe(200);
  }
  await vi.waitUntil(async () => (await admin("SELECT 1 FROM periods WHERE company_id = $1 AND closed_at IS NOT NULL", [shop.id])).length === 1, { timeout: 30_000, interval: 250 });
  const books = await visit("/export/books.csv?year=2026", { cookie: owner });
  expect([books.status, (await books.text()).split("\r\n").filter((l) => l.includes("42.50")).length]).toEqual([200, 2]); // one debit, one credit
  expect((await visit("/export/books.csv?year=2026", { cookie: reviewer })).status).toBe(403);
  expect(script.seen).toEqual([]); // and no model was asked
});
