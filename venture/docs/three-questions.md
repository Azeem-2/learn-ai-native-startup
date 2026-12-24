# The three questions

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.

## 1. What did we build?

A Universal AI Application: one product with a core we own, used in two ways. An AI Worker does the books by itself, on our site and WhatsApp. The same tools and screens open inside Claude, ChatGPT and other AI apps. See the [five tests](universal-ai-application.md).

## 2. How did we build it?

| Part | How | Proof (`product/`) |
| --- | --- | --- |
| Workers that survive a crash | Pi Durable, and Workflows for the monthly close | `test/workers/worker.test.ts`, `close.test.ts` |
| AI apps | One connector, its screens and tasks | `test/workers/mcp.test.ts`, `test/node/screens.test.tsx` |
| **KSoR:** what the expert knows | Only rules an expert approved reach the product. **There are none yet** | `test/node/rules.test.ts` |
| **SSoR:** what happened in each month | A case file nobody can rewrite | `src/core/`, `test/node/tools.test.ts` |
| **DSoR:** what may change the books | One door: who, which company, may they, is it a repeat, what the rules say | `test/node/door.test.ts` |
| Walls between companies | The database enforces them | `npm run test:walls` |

## 3. How did we enter the market?

**We haven't.** The plan: native first, with shops in Lahore, in person ([vertical-decision.md](vertical-decision.md)). The numbers that would make us change are in [moat.md](moat.md). The channel has [no results yet](funnel.md).

## How one person and an AI build this

The founder's words, 2026-12-14: "I use AI to accelerate software development, testing, research and repetitive operational work so that a single founder can build capabilities that would otherwise require a larger team. Ledger Desk combines AI automation with deterministic financial controls and qualified human review to protect accuracy and customer trust. My responsibility as founder is to understand customers, make product decisions, establish professional accountability and build a sustainable business."
