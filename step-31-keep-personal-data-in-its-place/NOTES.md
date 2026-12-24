# Step 31: Personal data

**Done when** (you write this): ______

Staging: <https://ledger-desk-staging.translate-worker.workers.dev>, last deployed on 2026-12-14, made-up data only. Production: not deployed.

> Written by Claude, last on 2026-12-14. **You fill in every ______ in your own words.** Don't tag the step before that.

## What exists

Asked for: A filter that masks personal details, and what it misses.

- [`venture/product/src/privacy/`](../venture/product/src/privacy/)
- [`venture/product/privacy-filter/`](../venture/product/privacy-filter/)
- [`venture/product/docs/privacy-filter-eval.md`](../venture/product/docs/privacy-filter-eval.md)

## What was checked

Found 80 of 101 in made-up texts. Chats hide emails, phones, cards and accounts before a model sees them. The container was never built: no Docker here.

The filter is a measured layer. It isn't anonymization and it guarantees nothing.

| | Recorded |
| --- | --- |
| Instance type set for the container | `standard-2`, at most 2 (`venture/product/cloudflare.config.ts`). Never run |
| Where it ran | Only on this PC (CPU, q4 weights) |
| Memory | 1730 MB |
| Time | 9.3 s to load, 2.7 s for 1,000 characters, 1.3 s for a short text (41 characters on average) |
| Cost per 1,000 texts | Not recorded |

Times and memory are from [privacy-filter-eval.md](../venture/product/docs/privacy-filter-eval.md).

## What only you can do

Give it examples of your own.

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
