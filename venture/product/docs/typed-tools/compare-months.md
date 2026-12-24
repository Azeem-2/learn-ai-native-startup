# Typed tool: compare_months

> **Claude's worked example.** Step 44 asks you to pick the activity from your own experience records and write this spec yourself. There are no records yet, because no customer has used the worker. Claude built this one as a worked example. Replace the spec with yours, or choose another activity.

**The repeated work.** "Why is this month higher than last month?" Without this tool, the model calls `ask_books` twice, subtracts the figures itself, and then guesses which supplier caused the change. The subtraction is arithmetic, so code should do it.

**What goes in.** A measure (spending, income or profit), the month to explain, and the month to compare it with.

**What comes out.** For each currency: before, after, the change, and the percentage. For each account that changed: the same, and the three names that changed most. Also how many entries each month has, and what was left out.

**Rules**

1. No model is called.
2. The figures equal those of `ask_books` for the same month.
3. Currencies are never added together.
4. If nothing came before, there is no percentage.
5. If a month has no entries, it says it can't compare. It doesn't treat the month as zero.
6. A person who isn't the owner never sees an owner-only account, its name or the size of its change, and is told that something was left out.
7. It reports what changed. It never gives a reason the books don't show.

**Tests.** `test/node/compare.test.ts`, one for each rule.

**Before and after.** Not measured. `docs/learning-report.md` needs real assignments.
