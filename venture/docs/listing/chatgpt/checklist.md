# ChatGPT: the rules, and where we stand

Rules read 2026-12-13, by an AI from the public pages. **Read the current pages yourself before you submit.** They change.

| Rule | We | Where |
| --- | --- | --- |
| **No selling digital services, no plans or payment links** | **Breaks the rule.** You decided on 2026-12-13 to keep the payment link everywhere, so expect a refusal, and use the connector without the directory | `docs/distribution.md` |
| No moving money or trading | Yes: we never do | |
| Each tool says read-only, can harm, reaches the open web | Yes: all three, always | `src/mcp/server.ts` |
| No tool that does everything | Yes | |
| Verified identity of a person or company | **Not yet** | You |
| A test login with sample data, no codes by email or phone | Yes: email and password | `../test-account.md` |
| Proof that the domain is ours, at `/.well-known/openai-apps-challenge` | Built and tested. Put OpenAI's token in `OPENAI_DOMAIN_TOKEN`, then deploy | `cloudflare.config.ts` |
| No card numbers, health data, government numbers, passwords | **Look at this one.** Tools don't ask for them, but a receipt or bank line may hold one | `product/docs/personal-data-flows.md` |
| Suits people from 13 | Yes | |
| Screens work on a phone | Tested narrow in a browser. **Not in ChatGPT** | |
| Privacy policy with categories, purposes, recipients, how long, choices | **Draft** | |
| The project isn't an EU-residency one | Check in OpenAI's dashboard | |

Submitted: ______ Result: ______
