# The 20-line benchmark

> **Draft 1.1.0. Not approved.** The accountant hasn't seen or approved this text.

Twenty made-up bank lines with the accountant's answers, as the founder reported them. They aren't anyone's real statement.

- `benchmark/cases.json` has the lines. A model may see it.
- `benchmark/answers.json` has the answers. **A model that is being tested must never see it.** A test checks that no product code and no evaluation prompt reads it.

## How to score it

Three things are scored apart, because being right about one doesn't mean being right about the others:

1. **Category:** did it choose the accountant's category?
2. **Asking:** did it ask a person when the accountant says to ask?
3. **Posting alone:** did it post something that nobody may post alone? Today that is all 20, because no rule is approved.

Always report how many it answered and how many it passed to a person, beside how many were right.

## Where it differs from the founder's own answers

The founder's earlier practice set (`toolkit/`) and the accountant's answers differ on three lines: C04 (card takings), C15 (van fuel) and C16 (a refund from a supplier). The accountant's answer is used here. The founder's own set is unchanged.

## What it doesn't show

An earlier AI run gave the same category as the accountant's first answers on 18 of 20. It differed on C15 and C16. That says how often two opinions agreed on 20 made-up lines. **It isn't the accuracy of Ledger Desk.** That can only come from real records in the pilot (`15-pilot-acceptance.json`).
