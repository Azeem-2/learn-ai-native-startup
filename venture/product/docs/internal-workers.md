# Our own AI workers

> **Where this comes from.** "My decisions" is copied from the founder's decision document of 2026-12-14. Claude tidied only its layout. The rest is Claude's, from the code. The academy asks for the founder to write each worker's contract, so the founder reads this, changes what isn't theirs, and confirms it before step 46.

## My decisions

**Worker 1, quality and evaluation.** Runs the scheduled tests, finds accounting errors, compares models, notices needless tool calls and suggests improvements. It can't approve an accounting policy or release anything.

**Worker 2, operations and close monitoring.** Watches background jobs, late closes, open exceptions, costs and whether the service is up. It finds problems and proposes what to do. It can't go round an approval, show customer information or finish financial records alone.

## What exists

| My worker | Today | Missing |
| --- | --- | --- |
| **Operations** | Built, as two: `office` writes a weekly brief of late closes, waiting customers, disputes and renewals from counts, with no AI. `support` sorts messages by urgency | Costs and service health aren't in the brief. They are in the logs |
| **Quality** | Not a worker. `npm run evals:check` and the GitHub workflows run the tests, and only when the founder turns them on | It should run by itself once there is a live product to watch |

## When they tell a person

| What | Who | How fast |
| --- | --- | --- |
| A possible leak, or wrong books | The founder | At once, by email. An answer within 1 staffed hour |
| A customer who can't work | The founder | At once, by email. Within 2 staffed hours |
| Late closes, late answers, disputes | The founder | The weekly brief |
| A test that fails | The founder | GitHub, when the workflow is on |

No email has ever been sent: the address for it isn't set up yet.
