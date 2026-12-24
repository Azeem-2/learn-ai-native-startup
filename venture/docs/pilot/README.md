# The pilot with three shops

> **Nothing has happened yet.** No shop has agreed, no record has arrived and no month has been closed. The accounting partner has proposed three shops in Lahore. Everything here is a tool for when they say yes.

| Shop | What it is | Bank lines a month, about | Agreed in writing | Records here |
| --- | --- | --- | --- | --- |
| A | Bakery and café | 140 | No | No |
| B | Grocery and departmental shop | 110 | No | No |
| C | Hardware and sanitary merchant | 80 | No | No |

That is about 330 lines a month, 660 in two months, and six months to close. Use the letters A, B and C everywhere. Never write a shop's name in this repository.

## Two months, kept apart

| | October 2026 | November 2026 |
| --- | --- | --- |
| Used for | Practice: finding mistakes and fixing them | The real test |
| Who has it | You, once each shop agrees | The accountant, until the rules are frozen |
| Folder | `dev-2026-10` | `blind-2026-11` |
| Is its score a result? | No. We built with it | Yes, if nothing changed after the freeze |

## The folder

Make one folder **outside this repository**, on a disk that is encrypted. The tools refuse a folder inside it.

```
<your pilot folder>/
  dev-2026-10/     the October files, lines.csv and months.csv
  blind-2026-11/   empty until the rules are frozen
  names.txt        names to replace, one on each line
  token-key.txt    made by the tool. Anyone who has it can match tokens to details
  frozen.json      made by the tool: the exact rules the blind month tests
```

## In order

1. Each shop agrees in writing: `consent.md`.
2. October's files arrive: `intake.md`. In `product/`, run `node scripts/pilot-intake.ts <folder> check dev`, then `clean dev`.
3. Work through October. Write each difference from the accountant in a copy of `templates/variance-log.csv`.
4. The accountant approves one exact version of the rules, and you commit it.
5. Run `node scripts/pilot-intake.ts <folder> freeze`. It refuses rules that aren't committed.
6. Only now does the accountant hand over November, without the answers.
7. Ledger Desk closes November. The accountant times the review, and gives the answers last.
8. Run `node reports/pilot.ts <folder> blind`.

If a rule changes after step 5, the tool won't open November any more. That is on purpose. Use another month as the blind one.

## The two tables

`templates/lines.csv` has one row for each bank line. `right_account`, `needs_person` and `high_risk` are the accountant's, written without seeing what Ledger Desk did. `its_account`, `asked`, `posted_alone` and `evidence` are what Ledger Desk did.

`templates/months.csv` has one row for each shop and month. Leave a cell empty when you don't know. Empty means "not known", and the report then says "not measured". Never write 0 for something nobody looked at.

**Filled in by hand for now.** Ledger Desk doesn't write these tables by itself yet. Check each row against the books.

## What the report shows

- Every target in `LedgerDesk-Rules-v1.1/15-pilot-acceptance.json`, as reached, missed or not measured.
- Accuracy is always beside how many lines it answered by itself. 100% right on 2% of the lines isn't a good result.
- Lines where it should have asked a person and didn't. One is too many.
- Percentages are rounded down, and times are rounded up.

## Until the rules are approved

No rule is approved, so Ledger Desk posts nothing by itself. "Accuracy on low-risk lines posted alone" will say "not measured".
