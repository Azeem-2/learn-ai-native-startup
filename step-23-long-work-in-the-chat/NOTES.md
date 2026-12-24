# Step 23: Long work in the chat

**Done when** (you write this): ______

Staging: <https://ledger-desk-staging.translate-worker.workers.dev>, last deployed on 2026-12-14, made-up data only. Production: not deployed.

> Written by Claude, last on 2026-12-14. **You fill in every ______ in your own words.** Don't tag the step before that.

## What exists

Asked for: Tasks, events and confirmation before anything that can't be undone.

- [`venture/product/src/mcp/confirm.ts`](../venture/product/src/mcp/confirm.ts)
- [`venture/product/src/mcp/`](../venture/product/src/mcp/)

## What was checked

A repeated or forged yes does nothing, in tests. The real ChatGPT and Claude each started a close, said what it waits for, and said they can't approve. Claude noticed by itself when it was done, and ChatGPT gave the right figures after.

**Fallbacks seen in each app** ([client-matrix.md](../venture/product/docs/client-matrix.md), 2026-12-14, web versions):

| | Claude | ChatGPT |
| --- | --- | --- |
| A close | Ran as a task. Claude noticed by itself when it was done | Ran as a plain job |
| Approval | Said it can't approve, and that someone else must on our page | Gave our page and said it can't approve. The page asked for the second step |
| No screens | Asked for words only, it answered from the books with no screen | While no screen would load, the answers were complete |

Claude Code wasn't tried.

## What only you can do

Read `venture/product/docs/long-work.md`: it holds your choices.

## Pictures

Taken by Claude on 2026-12-14 in the real apps, with made-up data. [What each app did](../venture/product/docs/client-matrix.md).

- [ChatGPT close started](chatgpt-close-started.png)
- [ChatGPT waits for the reviewer](chatgpt-waits-for-the-reviewer.png)
- [Claude close runs as a task](claude-close-runs-as-a-task.png)
- [Claude notices the close is done](claude-notices-the-close-is-done.png): retaken on 2026-12-24 after a new deploy, on a made-up shop with correct books. Claude started January's close, a made-up reviewer approved, and Claude reported it closed with no further message
- [claude.png](claude.png): the same close, just started (2026-12-24)
- [chatgpt.png](chatgpt.png): a copy of `chatgpt-waits-for-the-reviewer.png`, from 2026-12-14
- [What Claude said before the fix](claude-notices-before-the-fix.png): the double booking of 2026-12-14, kept as the record of that bug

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
