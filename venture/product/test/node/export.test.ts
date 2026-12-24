// A company can take its books with it: plain CSV files, for one of its owners only.
import { describe, expect, it } from "vitest";
import { exportFile } from "../../src/api/export.ts";
import { testCore } from "../support/core.ts";
import { admin, expense, makeShop } from "../support/seed.ts";

/** The whole entry at once, because the database refuses one that doesn't balance. */
const entry = (company: string, date: string, supplier: string, memo: string, amount: string) => admin(
  `WITH e AS (INSERT INTO entries (company_id, entry_date, memo, counterparty, idempotency_key) VALUES ($1,$2,$3,$4,$5) RETURNING id)
   INSERT INTO entry_lines (company_id, entry_id, line_no, account_code, amount, currency) SELECT $1, e.id, l.n, l.x->>'account', (l.x->>'amount')::numeric, l.x->>'currency' FROM e, jsonb_array_elements($6::jsonb) WITH ORDINALITY AS l(x, n)`,
  [company, date, memo, supplier, crypto.randomUUID(), JSON.stringify(expense(amount).lines)]);
const text = async (r: Response) => (await r.text()).replace(/^﻿/, "");

describe("taking your books with you", () => {
  it("gives an owner every entry of a year, debits equal to credits, and nothing of another company or year", async () => {
    const { core } = testCore(), a = await makeShop("A"), b = await makeShop("B");
    await entry(a.id, "2026-03-05", "Paper Barn", "Paper", "42.50");
    await entry(a.id, "2025-12-31", "Old Shop", "Last year", "9.00");
    await entry(b.id, "2026-03-05", "Secret Supplier", "Theirs", "77.77");
    const r = await exportFile(core, await a.as("owner"), "books.csv", "2026"), rows = (await text(r)).trim().split("\r\n");
    expect([r.headers.get("content-disposition"), r.headers.get("cache-control")]).toEqual(['attachment; filename="books-2026.csv"', "no-store"]);
    expect(rows).toHaveLength(3);
    const cells = rows.slice(1).map((x) => x.split(","));
    expect([cells.map((c) => c[6]).join(""), cells.map((c) => c[7]).join("")]).toEqual(["42.50", "42.50"]);
    expect(rows.join()).not.toMatch(/Secret|Old Shop/);
    expect(await admin("SELECT action FROM audit_log WHERE company_id = $1 AND action = 'books.exported'", [a.id])).toHaveLength(1);
  });
  it("gives what was asked and what a person decided, and nothing of another company", async () => {
    const { core } = testCore(), a = await makeShop("A"), b = await makeShop("B"), y = String(new Date().getUTCFullYear());
    for (const s of [a, b]) await admin("INSERT INTO questions (company_id, period, question, answer, answered_by) VALUES ($1,'2026-03',$2,'=1+1','r')", [s.id, `What was this at ${s.id}?`]);
    const asked = (await core.door.command(await a.as("owner"), "post_entry", expense("900.00"), "export-0001")) as { proposalId: string };
    await core.door.command(await b.as("owner"), "post_entry", expense("900.00"), "export-0002");
    const read = async (file: string, year: string) => (await text(await exportFile(core, await a.as("owner"), file, year))).trim().split("\r\n");
    const questions = await read("questions.csv", "2026"), before = await read("approvals.csv", y);
    expect([questions.length, questions[1]]).toEqual([2, expect.stringContaining(`What was this at ${a.id}?`)]);
    expect(questions[1]).toContain("'=1+1");
    expect([before.length, before[1]]).toEqual([2, expect.stringContaining(`${asked.proposalId},post_entry,PENDING_APPROVAL,`)]);
    await core.door.answer(await a.as("reviewer"), asked.proposalId, "approve");
    expect((await read("approvals.csv", y))[1]).toContain(a.people.reviewer);
  });
  it("only an owner, in person", async () => {
    const { core } = testCore(), a = await makeShop("A");
    for (const who of [await a.as("viewer"), await a.as("reviewer"), await a.as("owner", "ai-app")]) await expect(exportFile(core, who, "books.csv", "2026")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("a spreadsheet never runs what a customer or a bank wrote", async () => {
    const { core } = testCore(), a = await makeShop("A");
    await entry(a.id, "2026-03-05", '=HYPERLINK("http://evil.example")', 'says "hi", twice', "1.00");
    await admin("INSERT INTO bank_lines (company_id, source_id, line_date, description, amount, currency) VALUES ($1,'s1','2026-03-05','+cmd|calc',-1,'USD')", [a.id]);
    const books = await text(await exportFile(core, await a.as("owner"), "books.csv", "2026")), bank = await text(await exportFile(core, await a.as("owner"), "bank.csv", "2026"));
    expect(books).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
    expect(books).toContain('"says ""hi"", twice"');
    expect(bank).toContain("'+cmd|calc");
    expect(bank).toMatch(/,-1\.00?,|,-1,/); // an amount stays a number
  });
  it("gives back a receipt, as a download, and never another company's", async () => {
    const { core, files } = testCore(), a = await makeShop("A"), b = await makeShop("B"), key = `company/${a.id}/receipts/x`;
    await files.put(key, new TextEncoder().encode("a made-up receipt"), "image/png");
    const [d] = await admin("INSERT INTO documents_received (company_id, object_key, sha256, content_type) VALUES ($1,$2,$3,'image/png') RETURNING id", [a.id, key, "0".repeat(64)]);
    const r = await exportFile(core, await a.as("owner"), "receipt", d!.id);
    expect([await r.text(), r.headers.get("content-disposition")]).toEqual(["a made-up receipt", `attachment; filename="receipt-${d!.id}.png"`]);
    await expect(exportFile(core, await b.as("owner"), "receipt", d!.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const bad of ["x", "' OR 1=1"]) await expect(exportFile(core, await a.as("owner"), "receipt", bad)).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
  it("refuses a year or a file that doesn't exist", async () => {
    const { core } = testCore(), a = await makeShop("A"), owner = await a.as("owner");
    for (const year of ["", "26", "2026; DROP", "1800"]) await expect(exportFile(core, owner, "books.csv", year)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(exportFile(core, owner, "secrets.csv", "2026")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
