# What fifty jobs cost

Measured by Claude on 2026-12-14: 52 made-up jobs, the same 13 conversations four times, with a real model (Haiku 5.5). On this PC, with a test database, **not on Neon**. **Server costs aren't in it.** All 52 ended as they should: the right entry, the right question or the right refusal, checked by code.

| Kind of job | Jobs | Cost each | Tokens in | Tokens out | Seconds |
| --- | --- | --- | --- | --- | --- |
| Record an expense from a message | 8 | $0.0005 | 17,300 | 270 | 5 |
| Record one from a photo of a receipt | 4 | $0.0005 | 17,800 | 490 | 5 |
| Refuse or question a bad receipt (torn, or with orders in it) | 8 | $0.0003 | 13,100 | 350 | 5 |
| Ask for what is missing | 4 | $0.0004 | 17,100 | 300 | 5 |
| Send something to a reviewer, or stop a repeat | 12 | $0.0006 | 29,200 | 430 | 7 |
| Answer a question about the books | 8 | $0.0003 | 17,000 | 150 | 4 |
| Refuse another company, or tax advice | 8 | $0.0004 | 17,100 | 360 | 5 |
| **All 52** | **52** | **$0.0004** | | | **$0.023 in all** |

The first job of a run was slower, because the Worker was starting. Nearly all the tokens are the same instructions each time, and the provider charges a tenth for those.

## Against the guess of step 13

| | Guessed | Measured | Why it differs |
| --- | --- | --- | --- |
| A bank line or an expense | $0.0044 | $0.0005 | The guess used Sonnet. Haiku does it now, as you decided |
| Tokens in for each | 1,700 | 17,300 | The guess left out the instructions and tools. They are sent each time, at a tenth of the price |
| Tokens out for each | 100 | 270 | It also writes a reply |
| Models for one close of 100 lines | PKR 300, your planning figure | **Not measured.** 100 × $0.0005 would be about $0.05 | Sonnet steps in when Haiku can't, and a long case costs more. Keep PKR 300 until a real month is measured |
| Review | 30 minutes | **Not measured** | It needs a person. It is still the biggest cost by far |

**What this says:** the models are not what decides the price. The reviewer's minutes are. The cost model in `../../toolkit/cost-model/` keeps its guesses for the close, and they stay marked as guesses.

**Again:** `LIVE_MODEL=claude-haiku-5-5 node --env-file=.env.models evals/worker/run.ts`. It costs about half a cent.
