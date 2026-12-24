# The reviewer's screen

> **Where this comes from.** "My decisions" is copied from the founder's decision document of 2026-12-14. Claude tidied only its layout. The rest is Claude's, from the code. The academy asks for the founder to sketch it first, so the founder reads this, changes what isn't theirs, and confirms it before Defence 3.

## My decisions

| On the screen | Example, made up |
| --- | --- |
| The company, the month and its state | Demo Bakery, November 2026, in review |
| Counts | 100 bank lines, 96 reviewed, 4 exceptions |
| The queue, each with its reason and amount | Metro Flour Supply, missing receipt, PKR 12,500. Business account transfer, possible duplicate, PKR 25,000. Commercial oven deposit, capitalization review, PKR 85,000. Card sales settlement, settlement reconciliation, PKR 45,000 |
| One item opened | T001, Metro Flour Supply. Suggested category: Ingredients. Reason: missing receipt |
| What the reviewer can do | Approve, correct the classification, ask for clarification, reject |

Approving accepts a reviewed suggestion. Correcting changes the category. Rejecting stops it. Asking for clarification requests more information. **Final sign-off stays unavailable until the required checks pass.**

## What is built

| I want | Today |
| --- | --- |
| The queue with a reason for each | `review_month`, in the AI app and on our site |
| Approve | On our own page, with a code for that approval. Up to 25 ticked ones together |
| Reject, with a reason | Yes. It becomes a question to the owner |
| Ask for clarification | A question to the owner, for each bank line |
| Correct the category | **Not in one step.** Reject it, and answer the question with the right account |
| The receipt beside the entry | On our own page |
| Counts of reviewed lines | Open questions, waiting requests and lines with no entry. Not "96 of 100" |
| No sign-off while lines are open | Yes: the door refuses to close a month with an unmatched bank line |

"Correct" and the counts are the first things to ask a real reviewer about.
