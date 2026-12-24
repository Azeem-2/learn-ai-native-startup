# What it may learn

> **Where this comes from.** "My decisions" is copied from the founder's decision document of 2026-12-14. Claude tidied only its layout. The rest is Claude's, from the code. The academy asks for the founder to write and date these rules before anything learns, so the founder reads this, changes what isn't theirs, and confirms it before step 43.

## My decisions (2026-12-14)

One customer's correction isn't a rule for everybody. The way from a correction to a rule:

1. Notice a correction, or an exception that comes back.
2. Remove whatever shows which customer it was.
3. Write a candidate rule.
4. Say where it applies, and its exceptions.
5. Get a professional's approval.
6. Run the regression and security tests.
7. Give it a version, and release it.
8. Watch how it does, and be able to go back.

Every approved rule has a purpose, a source, where it applies, who approved it, a version and a way back.

## Two kinds of learning

| | A lesson for one company | A rule for all |
| --- | --- | --- |
| Example | "This shop's Tuesday transfer is for cleaning" | "A refund reduces the original expense" |
| Who approves | That company's owner | The accountant, in `ksor/` |
| Who sees it | That company only | Everybody it applies to, or one country |
| State | Built, and off for pilots | Built. **No rule is approved yet** |

## The numbers step 43 asks for

My document didn't set them. I asked Claude to choose, and these are in the code (`RULES` in `src/learning/learning.ts`):

| | |
| --- | --- |
| Evidence | At least 3 corrections by a person, from different pieces of work, in the last 8 weeks |
| Never enough alone | Text from a customer's document, a supplier or a bank line |
| The test | On a third of the examples, kept aside. It must help, and make nothing worse. The judge is a different model from the writer |
| First use | On 10% of the work. After 20 judged pieces it stays or goes back |
| It stops | After 3 weeks with nothing useful, or at $1 a month for a company |
