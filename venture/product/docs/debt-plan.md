# Debt plan

The founder's decision document of 2026-12-14 (1.12) set when each "good enough for now" ends. **Sprint 1 is done**, each fix with a test that failed first.

| When | What | Why then |
| --- | --- | --- |
| **Sprint 1, done 2026-12-13** | A1 to A13 in `../../docs/security-review.md`, and B1 to B5, B8 to B10, B13, B14 | They could hurt the first customer |
| **Sprint 2, before the first customer** | ~~Second factor (A15), confirmations in AI apps (A14)~~ (done 2026-12-13), ~~run the door and close on a Neon branch (B11)~~ (door tests and one close on staging, 2026-12-13), ~~decide how long to keep conversations and requests (B12)~~ (done 2026-12-14: a chat forgets after 30 idle days) | Needs the founder, a Neon branch, or both |
| **Sprint 3, before ten customers** | ~~Changing the signing key (A17)~~ (done 2026-12-13), add up answers in the database (B5) | Hard to do later, when keys and data are in use |

| Acceptable for now | Until | What would change that |
| --- | --- | --- |
| B7, one coordinator for all | 100 companies | Its response time passes 100 ms |
| B6, one privacy filter | The filter is turned on. Made-up data only until then | The first company that needs document search |
| A16, no scanner chosen | Before the first real receipt | Until then, real companies can't send files. The checks and the quarantine are built |
| B14, files first and a feed later | The first ten pilots, with bank files by hand | |
| Hyperdrive isn't used, so each request opens a database connection | The first load test | p95 over the target in `service-levels.md` |

Approved by the founder in their decision document, 2026-12-14 (1.12).
