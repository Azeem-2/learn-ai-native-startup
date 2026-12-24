# Debt audit

Made on 2026-12-13 by a separate AI that had not written the code, reading only. The question was what breaks at ten times the load. Nothing has real load yet, so these come from reading, not from measurements.

| # | Found | Weight | Now |
| --- | --- | --- | --- |
| B1 | Every minute, the schedule visited every company, busy or not | High | Fixed: one question to the database, then only the companies with work |
| B2 | The busiest lookups had no index | High | Fixed: `migrations/0010_review_fixes.sql` |
| B3 | Each match read every bank line and entry the company ever had, and a whole month was done in one step | High | Fixed: reads the one pair, and works in steps of 100 lines |
| B4 | One email for each bank line and reviewer | Medium | Fixed: one message for each pass, with the count |
| B5 | A question about the books could cover any number of years | Medium | Partly: three years at most. It is still added up in the Worker, not in the database |
| B6 | One privacy filter serves every company, one text at a time. A long document starts again from zero after a crash | Medium | Open. The filter is off |
| B7 | One coordinator object is asked about every command of every company | Medium | Partly: faster lookups, and old locks are removed. Still one object |
| B8 | Jobs that failed eight times went to a queue nobody read | Medium | Fixed: an alert and an email |
| B9 | A database query could hang for ever | Medium | Fixed: 15 seconds, or two minutes for erasure |
| B10 | Nothing recorded which migrations had run | Medium | Fixed: `npm run migrate` |
| B11 | Our tests can't show two things happening at the same moment | Medium | Open: needs a Neon branch |
| B12 | Conversations, requests and their decisions are kept with no end date | Low | Open: the founder and a professional choose |
| B13 | Payments: a result reported again after a day could be charged twice | Medium | Fixed: after 20 hours a person checks instead |
| B14 | A bank line could come in twice, from the feed and from a file | Medium | Fixed for a connected feed. Files first and a feed later is still open |

Findings I rejected: none.
