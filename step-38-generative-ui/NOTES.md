# Step 38: Generative UI

**Done when** (you write this): ______

Staging: <https://ledger-desk-staging.translate-worker.workers.dev>, last deployed on 2026-12-14, made-up data only. Production: not deployed.

> Written by Claude, last on 2026-12-14. **You fill in every ______ in your own words.** Don't tag the step before that.

## What exists

Asked for: A dashboard the model composes from approved parts.

- [`venture/product/src/tools/dashboard.ts`](../venture/product/src/tools/dashboard.ts)
- [`venture/product/src/screens/`](../venture/product/src/screens/)

## What was checked

The model can't add a part or a figure, in tests. Seen inside the real Claude and ChatGPT, light and dark, with the right figures.

**Intent eval** (20 requests, `venture/product/evals/intents.jsonl`): Haiku 5.5 20 of 20, Sonnet 5.5 20 of 20, on 2026-12-14, on this computer with made-up data ([eval-results.md](../venture/product/docs/eval-results.md)). Changes were made after seeing this set, so it says less than a first run.

## What only you can do

Read `venture/product/docs/parts.md`: it holds your choices.

## Pictures

Taken by Claude on 2026-12-14 in the real apps, with made-up data. [What each app did](../venture/product/docs/client-matrix.md).

- [ChatGPT dashboard dark](chatgpt-dashboard-dark.png)
- [ChatGPT dashboard light](chatgpt-dashboard-light.png)
- [Claude dashboard dark](claude-dashboard-dark.png)
- [Claude dashboard light](claude-dashboard-light.png)
- [Text](text.png): retaken on 2026-12-24 after a new deploy, on a made-up shop with correct books (Claude, Haiku 5.5)
- [Text before the fix](text-before-the-fix.png): the double booking of 2026-12-14, kept as the record of that bug
- [claude.png](claude.png): a copy of `claude-dashboard-light.png`
- [chatgpt.png](chatgpt.png): a copy of `chatgpt-dashboard-light.png`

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
