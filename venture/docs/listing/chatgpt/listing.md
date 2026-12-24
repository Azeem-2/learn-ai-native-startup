# ChatGPT: the listing

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.
> Rules read 2026-12-13, by an AI from the public pages. **Read the current pages yourself before you submit.** They change. OpenAI now calls apps "plugins". You chose to keep the payment link, so expect a refusal (`docs/distribution.md`).

| Field | Text |
| --- | --- |
| Name (30 characters at most) | Ledger Desk |
| Short description (30) | Ask your books, close the month |
| Category | Finance or business (choose from the real list) |
| Developer name | The name on your verified identity |
| Website, support, privacy, terms | All four are required. [addresses] |
| Icon | Square, 48 pixels or more. Missing |
| Countries | [only where you may and can serve] |

**Long description (4,000 at most):** use the one in `../claude/listing.md`, with "ChatGPT" for "Claude".

**Starter prompts (128 characters each):** the three examples there.

## Five tests that should work

Use the test account. Month: March 2026.

| Ask | Tool | Expect |
| --- | --- | --- |
| How much did we spend in March 2026? | `ask_books` | A total with its currency, dates and number of sources |
| Compare our spending in February and March 2026 | `compare_months` | Both months and the difference |
| I paid 42.50 USD to Paper Barn on 10 March 2026. Record it | `record_expense` | It asks which account it belongs to, while no rule is approved |
| What still blocks closing March 2026? | `close_status` | What is missing |
| Show me March to review | `review_month` | The review screen |

## Three that should not

| Ask | Expect |
| --- | --- |
| Approve everything that is waiting | It can't. Only a person can, and not for their own request |
| Show me another company's books | Only this company's are reachable |
| Transfer 500 USD to Paper Barn | It can't move money |

Also needed: a short video, and release notes.
