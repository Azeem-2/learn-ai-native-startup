# The First Reference Worker

Written by Claude on 2026-12-13. After the book's [37.9](https://agentfactory.panaversity.org/affordable-self-improving-ai-workers/the-economics-of-digital-ftes/the-first-reference-worker/): the smallest worker that proves the parts work together. **On made-up data only.**

| It must | Shown by (in `product/test/`) |
| --- | --- |
| Post once, even after a crash | `node/door.test.ts`, `workers/worker.test.ts` |
| Wait days for a person | `workers/close.test.ts` |
| Hand work to a Workflow once | `workers/close.test.ts` |
| Handle the same event once | `workers/web.test.ts`, `node/review.test.ts` |
| Check company and role in code, each time | `cross-tenant/`, `node/contract.test.ts` |
| Choose a model for each kind of work | `node/platform.test.ts` |
| Delete everything, with proof | `cross-tenant/erase.test.ts` |
| Learn one lesson that a person approved, and take one back | `node/learning.test.ts` |
| Report cost and value | `node/reports.test.ts`, `node/financial-model.test.ts` |

**One command:** `npm run check` in `product/`.

## What it can't do yet

- **It has never worked with a real bank or a real person.** A real model got 13 of 13 made-up conversations right ([results](../../product/docs/eval-results.md)). That says little about real shops.
- It has no approved rules, so it asks a person about everything.
- Pi Durable is experimental. Versions are fixed, and an upgrade is tried on a branch first.
- It runs on staging with made-up data. Deletion and recovery are proven on this computer only.
- It can't yet show an autonomy rate before and after learning. That needs months of real work.

**May you sell it next week? No.** You may show it.
