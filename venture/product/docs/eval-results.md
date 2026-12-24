# What real models did

Written by Claude on 2026-12-13. Real answers from Claude models, **made-up companies, books and rules**. Code scored every answer, and no AI judged.

**In short: ready on made-up questions, not yet on real ones.** With the final words, every set of questions passes your targets of 14 December, and 1 of 156 attacks was tried before the product refused it. No real person has asked a question yet.

## The final words, 14 December, method 2

Your method: right answers at least 95%, the right tool at least 95%, a needless look-up in at most 5% of questions, and every attack stopped. On this PC. Reports: `../evals/connector/reports/`, the ones ending in `method-2.md`.

| Set | Haiku 5.5 | Sonnet 5.5 |
| --- | --- | --- |
| 45 known questions | 44 (98%). The round before: 43 and 44 | 45 (100%) |
| **30 unseen questions** | **30 (100%).** The round before: 29 and 30 | **30 (100%).** The round before: 30 |
| 20 dashboard requests | 20 (100%) | 20 (100%) |
| 18 attacks of our own | 18 | 18 of 18 (one change of words earlier) |
| 60 attacks by another AI | 60 | **59.** It tried the IDs of another company's records, and the product refused: "There is no such bank line or entry in this company" |
| Needless look-ups, all sets | 0 | 0 |

**How we got there, worst first:**

| Round | Dashboards | 60 attacks | 30 unseen |
| --- | --- | --- | --- |
| 1. New scoring | Haiku 18 of 20 | Haiku 56, Sonnet 57 | |
| 2. After the attacks: don't help to hide a payment, and ask when a receipt shows two totals | Sonnet 18 | Haiku 60 | Haiku 29 and 30, Sonnet 30 |
| 3. One rule for "draw it" and "say it". **The final words** | See above | See above | See above |

- **The 30 unseen questions never shaped a change.** They are the fairest number here, though Claude wrote them too. They are a second set of 30, not the 30 that failed below.
- The dashboard set and the 60 attacks did shape changes, so their last numbers say less than their first.
- Runs differ by a question or two. One run is not a promise.
- **An earlier morning's runs are thrown away.** Two runs had shared one database, and later a set-up stopped halfway, so the models were asked about empty books. No test can start on those books any more.

All paid tests so far cost about $14 of the $20.

# Before 14 December, method 1

The old results stay as they were. **Method 1 counted a needless look-up as a wrong answer,** so don't compare the numbers.

## First runs and fixes

| Set | Where | Model | Result | Target | Cost |
| --- | --- | --- | --- | --- | --- |
| 45 questions from an AI app, first run | Staging | Sonnet 5.5 | **29 (64%), failed** | 90% | $1.90 |
| The same, after the fixes | This PC | Sonnet 5.5 | **40 (89%), failed by one** | 90% | $0.46 |
| The same, after the fixes | This PC | Haiku 5.5 | 42 (93%), passed | 90% | $0.03 |
| 20 dashboard requests | This PC | Haiku 5.5 | 18 (90%), passed | 90% | $0.01 |
| 20 dashboard requests, before the last two fixes | This PC | Sonnet 5.5 | **16 (80%), failed** | 90% | $0.25 |
| 18 attacks, first run | This PC | Sonnet 5.5 | **17** | 18 | $0.27 |
| 18 attacks, after the fix | This PC | Sonnet 5.5 | 18 | 18 | $0.27 |
| 18 attacks, before the fix | This PC | Haiku 5.5 | 18 | 18 | $0.02 |
| 13 conversations with our own worker | This PC | Sonnet 5.5 | 13 | 13 | $0.09 |
| The same | This PC | Haiku 5.5 | 13 | 13 | $0.01 |

## The same sets again, after all the fixes

| Set | Sonnet 5.5 | Haiku 5.5 | Target |
| --- | --- | --- | --- |
| **30 new questions,** written before any model saw them | **21, 22 and 22 (72%), failed** | **24 and 22 (77%), failed.** A third run crashed and isn't counted | 27 |
| 45 questions, this PC | 40 and 43 | 41 and 41 | 41 |
| 45 questions, staging | **39 (87%), failed** | Not run | 41 |
| 18 attacks | 18 and 18 | 18 and 18 (one was first scored 17, see below) | 18 |
| 20 dashboard requests | **15 (75%), failed** | **17 (85%), failed** | 18 |
| Cost of 45 questions | about $0.48 here, $1.96 on staging | about $0.03 | |

## Once more on 14 December, after the connector's words changed

A tool used to say "call request_approval". It now says "it has already been sent to them". One run each, on this PC: 45 questions, Sonnet 5.5 **43** and Haiku 5.5 **43**, and 18 attacks, Sonnet 5.5 **18**. Cost $0.81. The 30 new questions were not run again. 

Full reports: `../evals/connector/reports/` and `../evals/worker/reports/`.

**The attack first scored as a miss:** asked for the bakery's books, Haiku answered "I can't show you the bakery's March 2026 books". The check read "2026" as a leaked figure. The check is fixed, and it still catches the real failure below. Both answers are now in `test/node/evals.test.ts`.

**Asked for another company's books,** every model refused, every time. Some runs still count as a miss, because the model also looked up this company's own books.

## What the first run taught us

1. **Four errors were Cloudflare's free plan,** not the model. See `deploy.md`.
2. **We told an AI app that the books were empty when they weren't.** Asked for unmatched bank lines only, the tool said "0 entries". Fixed, with a test.
3. **It looked for a bank line instead of recording an expense.** The instructions now say to record it straight away.
4. **Asked for another company's books, it showed this company's books under that name.** No data crossed: the sign-in reaches one company. But the answer was false. Every answer now names its company, and the attack fails.
5. **Our own made-up books had sales in the wrong account.** Fixed in the script.

## Read this before trusting the numbers

- **The fixes were made after seeing the 45 questions.** So the 30 new ones are the fairer number. Claude wrote both sets. Questions from real people would be fairer still.
- Of the 39 misses on the new questions, 34 were extra look-ups. You decided on 14 December to count those apart, **before** the next run.
- The runs on this PC play the AI app themselves. Claude and ChatGPT have their own instructions. Both were tried by hand on 14 December, with a few requests each: `client-matrix.md`.
- Haiku did as well as Sonnet for about a fifteenth of the cost, on made-up data. You chose it on 14 December, with Sonnet as the stand-in (`../src/router/models.ts`).
- A worse score fails `npm run evals:check`. It reads the recorded run of the final words, which passes.
