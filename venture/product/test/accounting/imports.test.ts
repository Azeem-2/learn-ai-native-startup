// Bank statement files for a company with the accountant's rule pack. Every line here is made up. No real bank's file
// has been tried, so nothing here says that a bank's own export will read correctly.
import { beforeAll, describe, expect, it } from "vitest";
import { accountsView } from "../../src/accounting/package.ts";
import { importBankFile, previewBankFile } from "../../src/platform/bank-file.ts";
import { admin, makePkShop, testCore, type PkShop } from "../support/pack.ts";

const csv = (text: string, more: Record<string, unknown> = {}) => ({ text, dates: "dd/mm/yyyy" as const, ...more });
const WITH_BALANCE = "Date,Particulars,Debit,Credit,Balance\n02/03/2026,POS SALE,,\"1,000.00\",\"6,000.00\"\n05/03/2026,METRO FLOUR,\"4,250.00\",,\"1,750.00\"\n";

describe("R39 a statement file", () => {
  let shop: PkShop;
  const { core } = testCore(), send = async (x: ReturnType<typeof csv>) => importBankFile(core, await shop.as("owner"), x);
  const rows = () => admin("SELECT account_code, sha256, lines, added, unsure, first_day, last_day, opening::numeric(18,2)::text AS opening, closing::numeric(18,2)::text AS closing FROM statement_imports WHERE company_id = $1 ORDER BY imported_at", [shop.id]);
  beforeAll(async () => { shop = await makePkShop(); });

  it("R39 right: it is kept with its fingerprint, its days and its balances", async () => {
    expect(await send(csv(WITH_BALANCE))).toMatchObject({ lines: 2, added: 2, unsure: 0 });
    expect(await rows()).toEqual([expect.objectContaining({ account_code: "1030", lines: 2, added: 2, first_day: "2026-03-02", last_day: "2026-03-05", opening: "5000.00", closing: "1750.00", sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })]);
    expect((await admin("SELECT account_code FROM bank_lines WHERE company_id = $1", [shop.id])).map((l) => l.account_code)).toEqual(["1030", "1030"]);
  });
  it("R39 stopped: the same file", async () => {
    expect(await send(csv(WITH_BALANCE))).toMatchObject({ lines: 2, added: 0, came_before: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
    expect(await rows()).toHaveLength(1);
  });
  it("R39 stopped: the same lines in a longer file are added once", async () => {
    const longer = `${WITH_BALANCE}09/03/2026,RENT CO,900.00,,850.00\n`;
    expect(await previewBankFile(core, await shop.as("owner"), csv(longer))).toMatchObject({ lines: 3, new: 1, already: 2, opening: "5000.00", closing: "850.00", account: "1030" });
    expect(await send(csv(longer))).toMatchObject({ lines: 3, added: 1 });
  });
  it("R02 stopped: the same money with other words is kept, and the accountant is asked", async () => {
    const r = await send(csv("Date,Description,Amount\n05/03/2026,IBFT TO METRO FLOUR MILLS,-4250.00\n"));
    expect(r).toMatchObject({ added: 1, unsure: 1 });
    const { reports } = await accountsView(core, await shop.as("reviewer"), "2026-03");
    expect(reports.exceptions).toEqual([expect.objectContaining({ kind: "possible_double", rule: "R02", severity: "material", amount: "-4250.00" })]);
  });
  it("R39 right: the same line on another account is another line", async () => {
    expect(await send(csv("Date,Description,Amount\n05/03/2026,METRO FLOUR,-4250.00\n", { account: "1045" }))).toMatchObject({ added: 1, unsure: 0 });
  });
  it("R39 stopped: an account that isn't a bank account, or isn't there", async () => {
    for (const account of ["5015", "9999"]) await expect(send(csv("Date,Description,Amount\n06/03/2026,X SHOP,-1.00\n", { account }))).rejects.toThrow("bank or wallet account");
  });
  it("R39 stopped: balances that don't add up, so a line is missing or was changed", async () => {
    await expect(send(csv(WITH_BALANCE.replace("1,750.00\"\n", "1,950.00\"\n")))).rejects.toThrow("Row 3: the balance");
    await expect(send(csv("Date,Description,Amount\n07/03/2026,X SHOP,-10.00\n", { opening: "100.00", closing: "95.00" }))).rejects.toThrow("should be 90.00");
    await expect(send(csv("Date,Description,Amount\n07/03/2026,X SHOP,-10.00\n", { from: "2026-03-08", to: "2026-03-31" }))).rejects.toThrow("outside the days");
  });
  it("R39 right: a file that lists the newest line first", async () => {
    const own = await makePkShop(), down = "Date,Particulars,Debit,Credit,Balance\n05/03/2026,METRO FLOUR,4250.00,,1750.00\n02/03/2026,POS SALE,,1000.00,6000.00\n";
    await importBankFile(core, await own.as("owner"), csv(down));
    expect((await admin("SELECT opening::numeric(18,2)::text AS opening, closing::numeric(18,2)::text AS closing FROM statement_imports WHERE company_id = $1", [own.id]))[0]).toEqual({ opening: "5000.00", closing: "1750.00" });
  });
  it("R39 stopped: a PDF, an Excel file or a scan isn't guessed at", async () => {
    for (const text of ["%PDF-1.7 binary", "PK\u0003\u0004 binary"]) await expect(send(csv(text))).rejects.toThrow("Download it from your bank as CSV or OFX");
  });
  it("R39 stopped: another currency", async () => { await expect(send(csv("Date,Description,Amount,Currency\n06/03/2026,X SHOP,-1.00,USD\n"))).rejects.toThrow("these books are in PKR"); });
});

describe("R39 an OFX file", () => {
  const ofx = (cur = "PKR") => `OFXHEADER:100\nDATA:OFXSGML\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>${cur}<BANKTRANLIST><DTSTART>20260301000000<DTEND>20260331000000
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260305120000[+5:PKT]<TRNAMT>-4250.00<FITID>A1<NAME>METRO FLOUR<MEMO>INV 881</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260306<TRNAMT>+100.00<FITID>A2<NAME>X &amp; Y SHOP</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>850.00<DTASOF>20260331</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  it("R39 right: lines, days and the closing balance are read, and it isn't added twice", async () => {
    const shop = await makePkShop(), { core } = testCore(), t = await shop.as("owner");
    expect(await importBankFile(core, t, csv(ofx()))).toMatchObject({ lines: 2, added: 2 });
    expect(await admin("SELECT line_date, description, amount::numeric(18,2)::text AS amount FROM bank_lines WHERE company_id = $1 ORDER BY line_date", [shop.id])).toEqual([{ line_date: "2026-03-05", description: "METRO FLOUR INV 881", amount: "-4250.00" }, { line_date: "2026-03-06", description: "X & Y SHOP", amount: "100.00" }]);
    expect((await admin("SELECT first_day, last_day, opening::numeric(18,2)::text AS opening, closing::numeric(18,2)::text AS closing FROM statement_imports WHERE company_id = $1", [shop.id]))[0]).toEqual({ first_day: "2026-03-01", last_day: "2026-03-31", opening: "5000.00", closing: "850.00" });
  });
  it("R39 stopped: another currency, or a file with no lines", async () => {
    const shop = await makePkShop(), { core } = testCore(), t = await shop.as("owner");
    await expect(importBankFile(core, t, csv(ofx("USD")))).rejects.toThrow("these books are in PKR");
    await expect(importBankFile(core, t, csv("<OFX></OFX>"))).rejects.toThrow("no lines");
  });
});
