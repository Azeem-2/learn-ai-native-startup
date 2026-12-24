# When a shop's records arrive

One list for each shop and month. First check `consent.md`.

## What should be there

| Record | A | B | C |
| --- | --- | --- | --- |
| Bank statements for every day of the month | | | |
| Card and wallet settlement reports | | | |
| Till reports, with voids and returns | | | |
| Receipts and purchase bills | | | |
| Cash book and petty cash | | | |
| Opening balances, agreed by the accountant | | | |
| Stock counts at the start and the end | | | |
| Who owes the shop, and whom it owes | | | |
| Pay, if there are staff | | | |
| Loan papers, if any | | | |
| The accountant's own closed books, reconciliation, trial balance, profit and balance sheet | | | |

Write "yes", "missing" or "not used here". A missing record isn't a reason to guess.

## Before anyone works with it

- [ ] The files are in the pilot folder, outside this repository, on an encrypted disk.
- [ ] They came by a safe way. Not by email, and not in a chat with an AI.
- [ ] `node scripts/pilot-intake.ts <folder> check dev` was run. It names the file, the line and the kind of detail, and never shows the detail.
- [ ] People's names are in `names.txt`. **The tool can't recognise a name by itself.**
- [ ] `clean dev` was run, and a person read the cleaned copies from start to end.
- [ ] PDFs, pictures and Excel files: a person checked each one. The tool can't read them.
- [ ] Dates, amounts and the same supplier's name are still there and still match between files.
- [ ] The statement adds up: opening balance, plus every line, is the closing balance. Ledger Desk refuses it otherwise.
- [ ] For November: nobody who works on the product has seen it, and the rules are frozen.

## Bank files

Ledger Desk reads CSV and OFX files, and was tested only with made-up ones. **No file from a real bank was tried.** When the first one arrives, try it and write down here what happened. A PDF or Excel statement is refused with a message that says what to send.
