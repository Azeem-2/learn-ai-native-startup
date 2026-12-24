# LedgerDesk-Rules-v1.1

> **Draft 1.1.0. Not approved.** The accountant hasn't seen or approved this text. Only the accounting partner (`human:expert` in `ksor/`) can approve it, and only one exact version of it.

This is everything the accountant needs to read before saying yes or no: the rules, the limits, the accounts, who may do what, the tests, and what is still undecided. It is built from the founder's written summary of the accountant's answers (`provenance.md`). Nobody here has seen the accountant's own papers.

## What is in it

| Part | File | Made by |
| --- | --- | --- |
| 1. The 44 rules, to read | `01-rules.md` | script, from `ksor/knowledge/rules/` |
| 2. The same rules for a program | `02-rules.json` | script |
| 3. The limits | `03-thresholds.json` | hand |
| 4. The accounts for each kind of business | `04-chart-of-accounts.json` | hand |
| 5. Who may do what | `05-authority.json` | hand |
| 6. Closing a month | `06-closing-policy.md` | hand |
| 7. Open points | `07-exception-policy.md` | hand |
| 8. Laws, all unverified | `08-legal-registry.json` | hand |
| 9. Where each rule came from | `09-rule-to-source.md` | script |
| 10. Which tests prove each rule | `10-rule-to-test.md` | script |
| 11. The 20-line benchmark | `11-benchmark.md`, `benchmark/` | hand |
| 12. Twenty cases from the accountant's practice | `12-professional-cases.json` | hand |
| 13. Sixty more cases | `13-development-cases.json` | hand |
| 14. Open decisions | `14-pending-decisions.json` | hand |
| 15. What the pilot must reach | `15-pilot-acceptance.json` | hand |
| 16. The approval form, blank | `16-approval-form.md` | hand |
| 17. What changed | `17-change-log.md` | hand |
| Where it all came from | `provenance.md` | hand |
| A fingerprint of every file | `MANIFEST.json` | script |

## How to use it

1. The founder reads the diff and commits.
2. In `product/`, run `node scripts/stamp-commit.ts`. It prints the version, the commit and the fingerprint.
3. The founder copies those three into a copy of `16-approval-form.md`, **outside this repository**, and sends the copy and the package to the accountant.
4. The accountant approves, changes or refuses each rule, and signs outside this repository.
5. For each approved rule, the accountant, as `human:expert`, approves the file in `ksor/`. An AI never does this step.
6. `npm run build:rules` then ships the approved rules, and nothing else.

## To change something

Change a rule in `ksor/knowledge/rules/`, or a hand-made file here, and run `npm run build:rules-package` and `npm run build:policy` in `product/`. A test fails when the generated files don't match.

## What the limits do today

The limits already work in one direction: they make the product **ask more often**. They never let it do something alone. That needs an approved rule, and there are none.
