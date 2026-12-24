# Review of match.ts

**Draft review by Claude. The founder still has to do their own (step 3 asks for the mistake *you* caught).**

| Question | Answer |
| --- | --- |
| Does the code do only what the spec says? | Yes. It returns a result and changes nothing. |
| Was a test changed to make it pass? | No. The tests were run and failed before `match.ts` existed. |
| Is any case untested? | Rule 5's four-entry limit has no test for a five-part split, which comes back as `unmatched`. |
| Empty input, wrong type, huge list? | Empty list, bad decimal, impossible date and 5,000 entries are tested. |

## What to look at yourself

1. `splits` grows fast: 60 entries with one shared reference mean about 500,000 groups. Is a cap needed for a supplier that uses one reference for everything?
2. Rule 4 refuses a match when references differ. Banks often shorten references, so `INV-0007` and `INV-7` don't match. Ask the bookkeeper whether that is right.
3. The three-day window is a guess. Card payments can take longer over a holiday.
