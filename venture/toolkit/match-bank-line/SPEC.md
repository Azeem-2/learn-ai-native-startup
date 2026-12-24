# Match a bank line to a ledger entry

> Drafted by Claude as the domain expert. A qualified bookkeeper must confirm the rules before a customer relies on them.

`matchBankLine(line, entries)` takes one bank line and the open ledger entries, and returns one result:

- `matched`, with the entry IDs it matches;
- `ambiguous`, with every candidate, when more than one answer fits;
- `unmatched`, with a reason.

It never changes a record. A person decides every `ambiguous` and `unmatched` line.

## Rules

1. **Currency.** Both sides must have the same currency. Never convert.
2. **Amount and direction.** Amounts are exact decimals compared in minor units, and the sign counts: money out is negative. A refund (money in) never matches a purchase (money out).
3. **Date.** The entry is within three days of the bank line, either side, counted in calendar days.
4. **Reference.** When the line has a reference, an entry with the same reference wins over the others. An entry with a *different* reference is never matched by amount alone.
5. **Split payment.** If no single entry fits, two to four entries with the same reference as the line whose amounts add up exactly to it are a match. Without a shared reference, a sum is a coincidence, not a match.
6. **One answer or none.** If more than one candidate is left, return `ambiguous`. Never pick one.

## Cases

| # | Case | Result |
| --- | --- | --- |
| 1 | Same amount, same day, same reference | matched |
| 2 | Same amount, three days apart | matched |
| 3 | Same amount, four days apart | unmatched, `no_candidate` |
| 4 | Two entries with the same amount and no reference | ambiguous, both listed |
| 5 | Two entries with the same amount, one with the line's reference | matched to that one |
| 6 | A split payment: one line, two entries with its reference that add up | matched to both |
| 7 | Two unrelated entries that happen to add up | unmatched |
| 8 | A refund against a purchase of the same amount | unmatched |
| 9 | Same number, another currency | unmatched, `currency_mismatch` |
| 10 | Same amount, different references | unmatched |
| 11 | No entries | unmatched, `no_candidate` |
| 12 | An amount that is not an exact decimal, or an impossible date | throws, naming the field |
| 13 | 5,000 entries | answers in under a second |
