# Four ways to reach a customer

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.
> Rules read 2026-12-13, by an AI from the public pages. **Read the current pages yourself before you submit.** They change.

| | What we ship | Who it reaches | Its rules | Not included |
| --- | --- | --- | --- | --- |
| **1. Direct, by address** | The connector's URL | Any company with an app that can add a connector. **Start here: it needs no approval from a directory** | The customer's administrator decides | No discovery: you must send people to it |
| **2. Claude's connector directory** | A listing for the same connector | People browsing in Claude | [Submission](https://claude.com/docs/connectors/building/submission), [policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy). An automatic scan first, sometimes a person | No commands |
| **3. Claude plugin** | `venture/plugin/`: two commands and the connector's address | People who use Claude Code or plugins | [Submit a plugin](https://claude.com/docs/plugins/submit), from a public GitHub repository. A person reviews it | No paid work inside |
| **4. ChatGPT's directory** | A ZIP with the connector's address and listing | People browsing in ChatGPT | [Guidelines](https://developers.openai.com/apps-sdk/app-submission-guidelines), [submission](https://developers.openai.com/apps-sdk/deploy/submission). Verified identity, a person reviews it | **No selling of digital services, plans or payment links in the chat** |

No package works everywhere. The connector is the one part all four share.

**WhatsApp, our site and the API** don't depend on any of these. If every directory shut us out, customers could still work.

## A conflict you must settle

ChatGPT's rules forbid showing plans or linking to a payment page for digital services. Our connector does both when a company hasn't paid, because step 37 asks for it (`product/src/mcp/server.ts`, `payment`).

| Option | Cost |
| --- | --- |
| **No payment link for anyone in a chat.** Say "This company has no active plan. An owner can change that on our site" | Simple, and safe in every directory. One more step for the owner, and step 37's test changes |
| Hide it in ChatGPT only | Keeps step 37 elsewhere. The connector must recognise the app it is talking to |
| Don't list in ChatGPT's directory | Keeps everything. Customers add it by address |

Your choice: **keep the payment link in every app** (2026-12-13). So the third row holds: we don't apply to ChatGPT's directory while its rules forbid this, and customers add us by address. Claude recommends reading the rules again before you list anywhere.
