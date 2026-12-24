# Claude: the rules, and where we stand

Rules read 2026-12-13, by an AI from the public pages. **Read the current pages yourself before you submit.** They change.

| Rule | We | Where |
| --- | --- | --- |
| HTTPS address that stays up | **Not yet** | Staging only, for testing |
| OAuth 2.0 sign-in | Yes. It asks only to read unless the person ticks a box | `src/auth/auth.ts` |
| Every tool has a title and says if it only reads or can harm | Yes | `src/mcp/server.ts` |
| Reading and writing are separate tools | Yes | `src/tools/index.ts` |
| Tool names of 64 characters at most | Yes | |
| Financial actions need a person | Yes. We record entries, and move no money | `src/dsor/door.ts` |
| Collect only what is needed, not the conversation | Yes: only each tool's input | |
| No hidden instructions, none fetched from elsewhere | **Look at this one.** A company's own skill reaches the app, after its owner approves it | `docs/skills-over-mcp.md` |
| No advertising | Yes | |
| Test account with sample data | Ready to make | `../test-account.md` |
| Privacy policy, documentation, support contact | **Drafts** | A lawyer, then publish |
| Every tool tried in Claude | **Not yet.** Four were, on 2026-12-14 | `product/docs/client-matrix.md` |
| Domain is ours | **Not yet** | Buy it |
| Screenshots and icon | **Not yet** | |

Submitted: ______ Result: ______
