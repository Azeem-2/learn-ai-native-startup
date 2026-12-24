---
name: close-status
description: Says where a month's close stands in Ledger Desk and what it is waiting for. Use it when someone asks whether a month is closed, or what is holding it up.
argument-hint: "[month, such as 2026-03]"
---

Tell the person where the close of $ARGUMENTS stands. If they gave no month, ask which one.

1. Call `close_status` for the month.
2. Say in one sentence whether it is closed. Then list what it waits for: open questions, requests waiting for a reviewer, and bank lines with no entry. Give the counts as the tool gives them.
3. If something waits for them, offer to open `review_month`. Don't start a close with `start_close` unless they ask for it.

If the tool says the company has no active plan, give them the payment link from the message and stop.
