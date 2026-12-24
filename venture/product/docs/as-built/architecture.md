# Architecture, as built

Claude's description of the code, updated 2026-12-14. The founder's own architecture is in `docs/architecture.md` (step 17), with a list of where the two differ.

## The four layers

| Layer | What is in it | Where |
| --- | --- | --- |
| **1. Doors** | Site and approval pages, WhatsApp, MCP server with screens, public API, operator routes, bank and payment webhooks | `src/api`, `src/channels`, `src/mcp`, `src/screens`, `src/ops` |
| **2. Workers and processes** | The bookkeeper (Pi Durable, one Durable Object for each person and channel), the monthly close, document intake and weekly learning (Workflows), the stop switch and limits (Coordinator) | `src/worker`, `src/workflows`, `src/platform` |
| **3. What the company knows** | The expert's approved rules (KSoR), the case file (SSoR), memory, document search, shared skills | `src/ksor`, `src/ssor`, `src/learning`, `src/search`, `src/skills` |
| **4. The books** | The governed door (DSoR), and behind it an adapter: our own ledger, or an outside one | `src/dsor` |

**The accountant's draft rules** (`src/accounting`) sit beside layer 4, for shops in Pakistan. `policy.ts` holds the limits and accounts, `controls.ts` looks at each entry and match before the door decides, `authority.ts` says who may approve, `closing.ts` has the 18 checks and the reports, and `exceptions.ts` the open points. They only add questions. People use them on `/accounts`.

**What we own:** all four layers and the data. **What the host owns** (Claude or ChatGPT): the chat window, its model, and whether our tools are picked. Our MCP server runs no model at all.

## One request, all the way through

A shop owner sends a receipt photo on WhatsApp: "paper for the shop".

1. Meta calls our webhook. We check its signature, save the event and answer at once. The same event twice is one event.
2. The queue hands it to that person's conversation. The company comes from the linked number.
3. The photo goes to R2 under the company's own prefix. The model reads it, and calls `record_expense` with only what it can read.
4. The tool asks for what is missing, or sends a command to the door.
5. The door checks the person, the company, the role, the repeat key, the accounts, and the approved rules. There are no approved rules yet, so it records "needs approval" and stops.
6. A reviewer gets a signed link, signs in, sees the entry, the receipt and the reason, and approves.
7. The door checks everything again with fresh data, writes down what it is about to do, and posts through the adapter. It then records the outcome.
8. The case file gets the decision, with the rules relied on. The owner is told.

## Choices worth arguing with

- One Worker holds both faces. Simple to run, and one bad deploy stops both.
- Our own ledger is the default. An outside ledger's entries are read live and not mirrored, so nothing can be stale, and it is as slow as the vendor.
- The close uses no model. Where no rule covers a line, it asks.
- A database connection is kept for up to a second for the next piece of work, which sets its own company again. Cloudflare Hyperdrive could pool them better. Not tried.
