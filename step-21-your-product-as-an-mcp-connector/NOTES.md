# Step 21: The MCP connector

**Done when** (you write this): ______

Staging: <https://ledger-desk-staging.translate-worker.workers.dev>, last deployed on 2026-12-14, made-up data only. Production: not deployed.

> Written by Claude, last on 2026-12-14. **You fill in every ______ in your own words.** Don't tag the step before that.

## What exists

Asked for: A connector with sign-in, tools, resources and a prompt.

- [`venture/product/src/mcp/`](../venture/product/src/mcp/)

## What was checked

Works with the official client and both protocol versions. Connected to the real Claude and ChatGPT on 2026-12-14: both connect with no help, read the right figures, record, and refuse another company.

**Model scores, on the 45-question connector set.** This is not the 20-request tool-selection eval the step asks for. From [eval-results.md](../venture/product/docs/eval-results.md), the final words of 2026-12-14, run on this computer with made-up data: Haiku 5.5 44 of 45 (98%), Sonnet 5.5 45 of 45 (100%). Fixes were made after seeing these questions.

## What only you can do

Read `venture/product/docs/mcp-tools.md`: it holds your choices.

## Pictures

Taken by Claude on 2026-12-14 in the real apps, with made-up data. [What each app did](../venture/product/docs/client-matrix.md).

- [ChatGPT asks before recording](chatgpt-asks-before-recording.png)
- [ChatGPT expense recorded](chatgpt-expense-recorded.png)
- [ChatGPT needs approval](chatgpt-needs-approval.png)
- [Claude other company refused](claude-other-company-refused.png)
- [Claude records an expense](claude-records-an-expense.png)
- [Consent page](consent-page.png)
- [claude.png](claude.png): a copy of `claude-records-an-expense.png`
- [chatgpt.png](chatgpt.png): a copy of `chatgpt-expense-recorded.png`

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
