// Files people send: looked inside, scanned, and kept in quarantine until both say yes.
import { describe, expect, it, vi } from "vitest";
import { acceptFile, emptyQuarantine, lookInside, webScanner } from "../../src/files/accept.ts";
import { keepReceipt, waitingReceipts } from "../../src/tools/receipts.ts";
import { sha256 } from "../../src/core/hash.ts";
import { testCore } from "../support/core.ts";
import { jpeg, packed, pdf, png } from "../support/files.ts";
import { admin, makeShop } from "../support/seed.ts";

describe("looking inside", () => {
  it("takes a whole photo or PDF", async () => {
    for (const f of [png(), jpeg(), pdf(), packed("1 0 <</Type /Page /Contents 3 0 R>>"), pdf("1 0 obj <</Type /Catalog /OpenAction [2 0 R /Fit]>> endobj")]) expect(await lookInside(f)).toBeNull();
  });
  it("refuses what is cut short, hides something behind the picture, or would open far too large", async () => {
    const p = png(), j = jpeg();
    for (const f of [p.subarray(0, p.length - 5), new Uint8Array([...p, 80, 75, 3, 4]), j.subarray(0, 14), j.subarray(0, 3), png("", 0), pdf(undefined, "")]) expect(await lookInside(f)).toMatch(/damaged|complete/);
    for (const f of [png("", 60_000), jpeg("", 60_000)]) expect(await lookInside(f)).toMatch(/too large/);
    expect(await lookInside(new TextEncoder().encode("<html><script>alert(1)</script>"))).toMatch(/JPEG or PNG/);
    expect(await lookInside(new Uint8Array([...png(), ...new Uint8Array(5_000_001)]))).toMatch(/too big/);
  });
  it("refuses a PDF that runs something, carries a file or is locked, however it is written", async () => {
    for (const bad of ["/OpenAction <</S /JavaScript /JS (app.alert(1))>>", "/S /J#61vaScript", "/S /Launch /F (cmd.exe)", "/Type /EmbeddedFile", "/Names <</EmbeddedFiles 4 0 R>>", "/AcroForm <</XFA 5 0 R>>"]) {
      expect(await lookInside(pdf(`1 0 obj <<${bad}>> endobj`)), bad).toMatch(/more than pages/);
      expect(await lookInside(packed(`1 0 <<${bad}>>`)), `packed ${bad}`).toMatch(/more than pages/);
    }
    expect(await lookInside(pdf("1 0 obj <<>> endobj\n/Encrypt 9 0 R"))).toMatch(/locked/);
    expect(await lookInside(packed("1 0 <<>>", "/Filter /LZWDecode"))).toMatch(/can't read this kind/);
    expect(await lookInside(packed("a".repeat(30_000_000)))).toMatch(/damaged/); // a small file that unpacks into a huge one
  });
});

describe("the scanner", () => {
  const keys = (c: ReturnType<typeof testCore>, shop: string) => [...c.files.kept.keys()].filter((k) => k.includes(shop)).map((k) => k.split("/").slice(2, 3)[0]);
  it("keeps a clean file as a receipt, and leaves nothing in quarantine", async () => {
    const shop = await makeShop(), scan = vi.fn(async () => "clean" as const), c = testCore({ scan }), t = await shop.as("reviewer"), f = png("clean");
    expect(await keepReceipt(c.core, t, f)).toBe(await sha256(f));
    expect(keys(c, shop.id)).toEqual(["receipts"]);
    await keepReceipt(c.core, t, f);
    expect(scan).toHaveBeenCalledTimes(1);
  });
  it("an infected file never becomes a receipt, is written down, and goes after a day", async () => {
    const shop = await makeShop(), c = testCore({ scan: async () => "infected" }), t = await shop.as("reviewer");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(keepReceipt(c.core, t, png("bad"))).rejects.toMatchObject({ code: "INVALID_INPUT", message: expect.stringContaining("virus") });
    expect(keys(c, shop.id)).toEqual(["quarantine"]);
    expect(await waitingReceipts(c.core, t)).toEqual([]);
    const id = await sha256(png("bad")), r = await c.use(t, "record_expense", { receipt_id: id, supplier: "Paper Barn", date: "2026-03-10", total: "5.00", currency: "USD", tax: null, note: null }).catch((e) => e);
    expect(r.code).toBe("NOT_FOUND"); // a model that knows the ID still can't use it
    expect(await admin("SELECT action FROM audit_log WHERE company_id = $1", [shop.id])).toEqual([{ action: "file.refused" }]);
    const day = 86_400_000;
    expect(await emptyQuarantine(c.files, shop.id, new Date(Date.now()))).toBe(0);
    expect(await emptyQuarantine(c.files, shop.id, new Date(Date.now() + 2 * day))).toBe(1);
    expect(keys(c, shop.id)).toEqual([]);
  });
  it("with no scanner, or one that fails, nothing is accepted or kept", async () => {
    const shop = await makeShop(), t = await shop.as("reviewer");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const scan of [null, async () => { throw new Error("down"); }]) {
      const c = testCore({ scan });
      await expect(keepReceipt(c.core, t, png("x"))).rejects.toMatchObject({ code: "UNAVAILABLE" });
      expect(keys(c, shop.id)).toEqual([]);
    }
    await admin("UPDATE companies SET plan = 'sandbox' WHERE company_id = $1", [shop.id]); // made-up files only
    expect((await acceptFile(testCore({ scan: null }).core, shop.id, png("x"), "user:x")).contentType).toBe("image/png");
  });
  it("asks the scanner with the bytes and the key, and believes only a clear answer", async () => {
    const asked: Request[] = [], answer = (body: string, status = 200) => webScanner({ url: "https://scan.test/", key: "k", fetch: (async (u: string, i: RequestInit) => { asked.push(new Request(u, i)); return new Response(body, { status }); }) as typeof fetch });
    expect(await answer('{"verdict":"clean"}')(png())).toBe("clean");
    expect(await answer('{"verdict":"infected"}')(png())).toBe("infected");
    expect([asked[0]!.headers.get("authorization"), new Uint8Array(await asked[0]!.arrayBuffer()).length]).toEqual(["Bearer k", png().length]);
    for (const [body, status] of [['{"verdict":"clean"}', 500], ['{"verdict":"maybe"}', 200], ["OK", 200], ["{}", 200]] as const) await expect(answer(body, status)(png())).rejects.toThrow();
  });
});
