# Specification: the first slice

> **Where this comes from.** "My decisions" is copied from the founder's decision document of 2026-12-14. Claude tidied only its layout. The rest is Claude's, from the code. The academy asks for the founder to write it by hand, with the expert for the rules, so the founder reads this, changes what isn't theirs, and confirms it before Defence 3.

## My decisions

**The goal:** small businesses finish an accurate, understandable and professionally reviewed monthly close with little effort of their own.

| In | Out |
| --- | --- |
| Bank statements | Reconciled transactions |
| Receipts and invoices | Categorized records |
| Opening balances | Trial balance |
| Sales summaries | Profit and loss statement |
| Cash records | Cash flow information |
| The owner's answers | Resolved exceptions |
| The reviewer's decisions | Reviewed close report |

A report that still needs information is marked incomplete.

| What goes wrong | What the product does |
| --- | --- |
| The same file is imported twice | No entry is made twice |
| An invalid document | Refuse or quarantine the file |
| The AI classifies wrongly | A person reviews and corrects it |
| Evidence is missing | Make an exception |
| An entry doesn't balance | Refuse it |
| Someone without the right asks | Refuse, and record it |
| A background job is interrupted | Continue safely from its saved state |
| The reconciliation is incomplete | Stop the final close |

| Quality | Target |
| --- | --- |
| Available in production | 99.9% a month, as an aim |
| An ordinary API answer | Under two seconds for 95 of 100, where practical |
| A database question | Stops after 15 seconds |
| The books | Every posted entry balances |
| Companies kept apart | No access to another company, ever |
| Data lost after a disaster | 24 hours or better |
| Time to be back | Four hours or better |
| Traceable | Every change to the books names an authorized person |

## The two conversations

Step 17 asks for these in the slice, and my document didn't cover them. Claude's words, from the code.

- **Telling it.** "Paper for the shop, 142.50", with a photo. It reads what it can, asks for what is missing, and records the expense. With no approved rule a reviewer must agree.
- **Asking it.** "What did we spend in March?" Code adds up the figure from the books. The answer names the company, the dates and the time it was read.

## More cases the code covers

Step 17 lists these, and each has a test: a refund, another currency, an owner who never answers (the close ends as "not closed" after about 30 days), the accountant refusing the close, a crash after posting, and two messages at once. See `docs/edge-cases.md`.

## What isn't true yet

| Target or output | Today |
| --- | --- |
| Opening balances, a trial balance and cash records | **Not in the product.** It has entries, bank lines, spending, income, profit and the change in cash. The accountant should say which are needed for the first pilot |
| An exception for every missing receipt | The reviewer sees the reason on each request. A receipt isn't required until a rule says so |
| 99.9%, two seconds, 24 hours, four hours | Aims. Never measured in production. The restore drill hasn't been done |
