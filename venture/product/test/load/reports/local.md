# Load run, 2026-12-13 10:27 UTC

Where: this computer (`cf dev`, with PGlite, which runs one statement at a time). It tests that the work is right when everything happens at once. It says nothing about speed on Cloudflare or Neon.

8 made-up companies, 5 bank lines each. Every close started at the same moment, twice. Model cost: none, the close uses no model.

| | |
| --- | --- |
| Months closed and signed off | 8 of 8 |
| Time until the last one did | 217 s |
| Requests | 232 |
| Requests that failed | 0 |
| Times a company saw anything of another's, or work was lost or done twice | 0 |
| Made-up companies erased at the end | 8 of 8 |

| Request | Count | Half within | 95% within | Slowest |
| --- | --- | --- | --- | --- |
| start_close | 16 | 9166 ms | 12413 ms | 12413 ms |
| close_status | 40 | 4546 ms | 8169 ms | 8258 ms |
| list_questions | 32 | 4750 ms | 14750 ms | 14816 ms |
| answer_question | 40 | 4075 ms | 7001 ms | 7206 ms |
| ask_books | 32 | 6348 ms | 16725 ms | 16812 ms |
| list_requests | 24 | 5474 ms | 21302 ms | 21879 ms |
| approve | 48 | 14027 ms | 20882 ms | 21405 ms |

