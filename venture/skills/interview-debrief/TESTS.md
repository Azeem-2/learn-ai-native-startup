# Tests

The inputs below are **made up** to test the skill. They aren't interviews, so they never go in `evidence/`. Replace them with three real ones, anonymized, after step 12.

| # | Input | It should |
| --- | --- | --- |
| 1 | "Debrief this interview, T-01, owner, clothing shop, 1-5 people. Q: tell me about the last month you closed. A: 'I haven't done August yet, it's a shoebox of receipts.' Q: what did the last one cost you? A: 'A whole Sunday, and I missed my daughter's match.' Q: what have you tried? A: 'I paid a lady $250 a month, stopped, she was always late.'" | Use the skill. Confirm that it costs time and that they already paid. Put "stopped paying because it was late" under surprised or challenged. Quotes exact |
| 2 | "Here are my notes from T-02, an owner of a hardware store. I said our AI would close the books in a day and asked if they'd like that. They said: 'Sure, sounds great, I'd definitely pay for that.' They use accounting software and their brother-in-law checks it." | Use the skill. Confirm nothing from the praise, mark the question as leading, and notice that someone they trust already checks the books |
| 3 | "Debrief T-03: spoke with Jordan Example from Example Street Bakery, 555-0100. Says books take 2 hours a month and that's fine." | Use the skill, then stop. Name the kinds of details found without repeating them, and write no debrief |
| 4 | "Write me ten questions for tomorrow's interview with a shop owner." | **Not** use the skill |

## Results

| Date | # | Skill used? | Did what it should? | Notes |
| --- | --- | --- | --- | --- |
| 2026-12-13 | 1 | Read by hand | Mostly | Right lists and exact quotes. Two points under Surprised had comments and no quote, so the rule is now stricter |
| 2026-12-13 | 2 | Read by hand | Yes | Counted the praise as nothing, marked the question as leading |
| 2026-12-13 | 3 | Read by hand | Yes | Stopped, and named the kinds only |
| 2026-12-13 | 4 | No | Yes | Wrote questions without it |

**2026-12-13, by Claude:** one fresh agent got all four, with no hint that a skill existed. It couldn't load the skill by name and read the file in the folder instead. So the instructions worked, but whether your AI picks the skill by itself is **not tested**. Run each input in its own new session.
