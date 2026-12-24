# Step 18: The durable worker

**Done when** (you write this): ______

Staging: <https://ledger-desk-staging.translate-worker.workers.dev>, last deployed on 2026-12-14, made-up data only. Production: not deployed.

> Written by Claude, last on 2026-12-14. **You fill in every ______ in your own words.** Don't tag the step before that.

## What exists

Asked for: A worker on Pi Durable, one door to the books, two adapters.

- [`venture/product/src/worker/`](../venture/product/src/worker/)
- [`venture/product/src/dsor/`](../venture/product/src/dsor/)
- [`venture/product/src/tools/`](../venture/product/src/tools/)
- [`venture/product/src/ksor/`](../venture/product/src/ksor/)
- [`venture/product/docs/cost-report.md`](../venture/product/docs/cost-report.md)
- [`venture/product/src/accounting/`](../venture/product/src/accounting/)

## What was checked

Crash, repeat and refusal tests pass in Cloudflare's runtime. Haiku does the work and Sonnet steps in when it can't. Draft limits make it ask more often for shops in Pakistan, and never let it post alone.

## What only you can do

Do the five-mistakes review yourself. Approve rules with the expert.

**Other companies:** the tests that try to cross from one company to another pass on this computer (`npm run test:walls`).

## Yours

| | |
| --- | --- |
| What you changed or decided, and why | ______ |
| Your Gilsdorf grades, round by round | ______ |
| Practice questions: score, and the domains you missed | ______ |

## Reflection

1. What I learned: ______
2. What was hard, and how I got past it: ______
3. What I will learn next on my own: ______
