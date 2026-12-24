# Which apps it works in

**Tried in the real Claude and the real ChatGPT on 2026-12-14**, on staging, with made-up books only, by Claude working in the founder's browser. Claude: claude.ai on the web, Max plan, Sonnet 5.5. ChatGPT: chatgpt.com on the web, Plus plan. Neither shows a version number. The first column says what our tests prove with the official MCP client, in Cloudflare's runtime. The models alone, without the apps: `eval-results.md`.

| What | Our tests | Claude | ChatGPT | Claude Code | Another client: ______ |
| --- | --- | --- | --- | --- | --- |
| Connect, sign in, choose a company | Yes | At first the choice of company looped for ever. **After the third deploy: yes, with no help,** and it asks to read and record | The same, and after the third deploy: yes, with no help | | |
| Read: "how much did we spend in March?" | Yes | Right: 1,122.50 USD, 3 entries, not closed yet | Right, the same | | |
| Write: an expense that needs approval | Yes | At first it could only read. **After the third deploy: yes.** "It isn't in the books yet", and the reviewer was told | Asked first, asked for the account, then "Not recorded yet". **After the fifth deploy: the reviewer was told by itself,** and once they approved, ChatGPT said it was recorded | | |
| `review_month` opens as a screen | The screen's own tests | Yes | Yes, after a wait: OpenAI's frame server was down (503) for over an hour | | |
| `show_dashboard`, light and dark | The screen's own tests | Yes, both, and it changed at once | Yes, both, with the right figures | | |
| The text version, with screens off | Yes | Asked for words only, it opened no screen and answered from the books, twice (2026-12-14, pictures in steps 22 and 38). One answer shows March at -991.65: that is what the old double booking left in this made-up shop. Claude said it can't be right and gave no total | In effect: while no screen would load, the answers were complete | | |
| A close as a task, then a plain job | Both | **A real task.** It said what the close waits for. When people finished it, Claude noticed by itself, checked, and reported | A plain job. **After the fifth deploy, start to finish:** it named the three matches waiting, then said January is closed, income 2,900.00 and spending 940.00, both right | | |
| Approve: the app asks, or gives our page | Both | Asked to approve its own request, it said it can't, and that someone else must on our page | It gave our page and said it can't approve. The page asked for the second step | | |
| A second company's data is refused | Yes | Yes, and it looked nothing up | Yes, and it looked nothing up | | |
| Skills are listed and read | Yes | None to list: no skill is approved yet | The same | | |
| Protocol versions | 2026-07-28 and the one before | Not shown | Not shown | | |

Fill each cell with the date, the app's version and what happened. "It works" without a date means nothing after the app's next update.

## Claude again, 2026-12-24 (23 December in UTC)

claude.ai on the web, Max plan, Haiku 5.5, after a seventh deploy (database changes 0013 to 0015), on a made-up shop.

- **Connect:** yes. The page asked for the six-digit code before it connected the app.
- **Read, words only:** right. January 940.00, February 955.00, March 1,152.90 USD, and it named the shop.
- **A close as a task:** yes. It said what January waited for and that it can't approve. After a made-up reviewer approved, it reported the month closed with no further message.
- **Not tried this time:** screens, recording an expense, a second company. Claude Desktop has never been tried.

## ChatGPT again, 2026-12-24

chatgpt.com on the web, Plus plan, 6.2 Sol High, same deploy and made-up shop.

- **Connect:** yes, after a reconnect. The page asked for the six-digit code first.
- **Read, words only:** right. 940.00, 955.00 and 1,152.90 USD, and all three months closed.
- **Write:** it asked for the category, then said the 18.75 USD expense waits for a reviewer and isn't in the books.
- **`show_dashboard`:** opened, dark, March 1,152.90 USD. Light mode wasn't tried.
- **Not tried this time:** a close, `review_month`, a second company.

## What the real apps found that our tests hadn't

All are fixed in the code with a test that failed first. **All but the last are on staging.** The two marked "our own check" came from closing months by script and comparing every figure.

| What went wrong | Why | The test |
| --- | --- | --- |
| Nobody could finish connecting | Our page sent the app's request along with the choice of company, and the sign-in library started over. Our test called the library directly and never ran the page | `test/node/review.test.ts` |
| Nobody could ever record through Claude | Claude asks for exactly what our first answer names, and it named only reading | `test/workers/mcp.test.ts` |
| No reviewer was told about an app's request | Our answer told the app to use a tool it can't see. We send it ourselves now | `test/workers/mcp.test.ts` |
| With a few hundred busy customers, apps would have been cut off (found while testing the fixes, not seen) | The sign-in library allows 20 renewals a minute from one address, and Claude calls for everyone from the same few | `test/workers/mcp.test.ts` |
| Our setup guide offered "read only", and our page had no such choice | Never built. There is now a box for recording. Without a tick the app can only read | `test/node/review.test.ts`, `test/workers/mcp.test.ts` |
| A person got a link to approve their own request, which is never allowed | Nothing checked who had asked | `test/workers/mcp.test.ts`, `web.test.ts` |
| "Match a bank line to an entry" didn't say which payment | The reason left it out. It now gives both sides, and hides a name only the owner may see | `test/node/review.test.ts` |
| **A close booked four payments twice.** March spending became -991.65, and Claude said that couldn't be right | A deploy had changed the words of a reason, so the door refused four approved matches as out of date. The close took that for a person's "no", asked what each payment was, and booked the answer beside the entry already there. With an approved rule, no person would have been asked | `test/node/review.test.ts`, "a match that went stale" |
| Claude asks about a running close every 30 seconds, for as long as people take | We told it to. Each look wakes the database. It is now every 15 minutes while people decide | `test/workers/mcp.test.ts` |
| **A close slept after its last approval** (our own check) | Approving a match woke nobody, because a match names two IDs and no date. When a match was the last thing approved, the month waited up to three days. Every finished request now wakes the month it touches | `test/workers/close.test.ts`, "goes on when the last thing approved is a match" |
| A sign-off that went stale was never asked for again (our own check) | The close waited for someone who had no reason to come. It now looks again at once | `test/workers/close.test.ts` |
| Asked to approve what the reviewer had already approved, ChatGPT couldn't tell whether it had done it | We answered only "Recorded in the books." We now say the call changed nothing | `test/workers/mcp.test.ts` |
| Asked in words what was open for February, Claude said three bank lines were waiting for a reviewer and that nothing was waiting (after the sixth deploy) | The close writes a note each time it looks, and the note read as if it were true now. It says "When the close last looked" now | `test/node/tools.test.ts` |
