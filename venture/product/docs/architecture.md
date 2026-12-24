# Architecture

> **Where this comes from.** "My decisions" is copied from the founder's decision document of 2026-12-14. Claude tidied only its layout. The rest is Claude's, from the code. The academy asks for the founder's own sketch first, so the founder reads this, changes what isn't theirs, and confirms it before Defence 3.

## My decisions

Customers reach Ledger Desk through its web application or authorized MCP clients. Who they are and which company they belong to is checked before any financial information.

Cloudflare Workers handle incoming requests, while Pi Durable coordinates persistent background work. The accounting engine applies fixed validation, reconciliation and integrity rules.

AI models receive only what they need to make a structured suggestion. Material financial decisions need an authorized person's approval. Financial records are in a database that separates every company, and supporting documents are encrypted and access-controlled.

Every significant action leaves an audit record. Background jobs support retries, recovery and duplicate prevention. Shared infrastructure never means shared customer data.

**Why Pi Durable on Cloudflare.** Ledger Desk needs work that lasts and recovers, not only a question and an answer. A close has several stages, background jobs, questions to the customer and approvals over several days. It keeps its state through interruptions and retries, and the managed service is less for one founder to run.

**I would change my mind** if tests showed unreliable recovery, too much delay or cost, weak security controls, harmful dependence on the vendor, or rules about where data may be. The accounting engine and core logic stay separate enough to move.

## The four layers, and what is built

| Layer | In Ledger Desk | State | Built in step |
| --- | --- | --- | --- |
| **1. Channels and faces** | Our site, WhatsApp, Claude and ChatGPT through MCP, a public API | Slice. WhatsApp is built and not connected to a number | 20 to 23, 29 |
| **2. Core** | The worker (Pi Durable), the monthly close (Workflows), one set of tools for every face, skills | Slice. No shared skill ships until the expert approves one | 18, 19, 21, 39 |
| **3. Trust** | Sign-in, company and role from the database on every call, the door's fixed checks, approvals on our page with a code for each | Slice | 17 to 20, 30 |
| **4. Data** | Neon (books, case files, memory, usage), R2 (receipts), in our own accounts | Slice | 5, 18, 19, 30 |

## The same product, in the book's six layers

| Layer | Part |
| --- | --- |
| Channels connect | Site, WhatsApp, AI apps, API |
| Runtime executes | Pi Durable, one for each person and channel. Workflows for the close |
| Memory remembers | Lessons an owner approved. Off for pilots |
| **KSoR** knows | `ksor/`: the expert's approved rules. **None yet**, so everything asks a person |
| **SSoR** tracks | One case file for each company and month: what happened, who said it, which rule was used |
| **DSoR** acts | The door, over our own ledger (`native-neon`). QuickBooks or Xero may come later. Only a simulated one exists |

The door's operations: post an entry, match a bank line, close a month, attach a document, import bank lines, and reads. The details are in `as-built/architecture.md`.

## Where my words and the code differ

| I wrote | Today |
| --- | --- |
| Pi Durable coordinates background work | Pi Durable runs the conversations. Cloudflare Workflows runs the close, with no AI model |
| Supporting documents are encrypted | By Cloudflare, on its disks. Not with a key of ours |
