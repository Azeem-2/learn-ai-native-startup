# Long work

> **Where this comes from.** "My decisions" is copied from the founder's decision document of 2026-12-14. Claude tidied only its layout. The rest is Claude's, from the code. The academy asks for the founder to list the long work, the moments and what can't be undone, so the founder reads this, changes what isn't theirs, and confirms it before Defence 3.

## My decisions

| Stage | What happens |
| --- | --- |
| 1. Received | Files arrive and belong to a company and a month |
| 2. Validating | Check structure, duplicates and completeness |
| 3. Extracting | Make transactions and supporting records uniform |
| 4. Classifying | Apply approved rules and AI suggestions |
| 5. Reconciling | Compare bank balances, entries and evidence |
| 6. Waiting for clarification | Ask authorized people for what is missing |
| 7. Human review | The reviewer looks at exceptions and approves adjustments |
| 8. Finalized | Make the approved reports, lock the month, keep the history |

Every background job has its own ID, saved state and safe retries. Customers see progress without keeping a browser open. Final actions need a clear yes. Stopping never leaves half-posted records.

An automatic close starts on the second of the month, and never finishes without a person.

## What is built

| Stage | Today |
| --- | --- |
| 1 to 3 | The file is checked before anything is added, and a repeat adds nothing |
| 4 | Approved rules only. **The close uses no AI model.** Without a rule it asks |
| 5 | Matches bank lines to entries, and tells the reviewer what the bank doesn't show. It doesn't compare closing balances |
| 6 and 7 | Waits up to about 30 days, with reminders |
| 8 | Locks the month. The report is a short summary |

**What can't be undone, and the question before it:** closing a month, posting an entry, matching a bank line (each approved on our page with a code for it), stopping a close and rejecting (asked again in the app or on our page), and deleting a company (only us, by a typed command).

**What a customer hears:** `close.waiting_for_you`, `close.ready_to_approve`, `close.report_ready`. Each has IDs and the month, with no amounts or names.
