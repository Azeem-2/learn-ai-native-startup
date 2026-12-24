# Ledger Desk: the product

One Cloudflare Worker, one codebase, two faces: a standalone AI Worker (chat on the site's API and WhatsApp) and an MCP server with screens for Claude, ChatGPT and other AI apps. Read `../CLAUDE.md` first. `docs/as-built/architecture.md` is the map.

> Claude wrote this from the code. Each decision, and who made it, is in `../docs/decision-log.md`.

## Commands

```bash
npm run check        # types, every Node test, the whole Worker in Cloudflare's runtime
npm run test:walls   # only the walls between companies
npm run build        # limits, rules, skills, screens, openapi.json, plugin. CI fails if the results aren't committed
npm run build:rules-package   # after changing a draft rule, a limit or an accounting test: remakes ../docs/LedgerDesk-Rules-v1.1
npm run local:db     # then, in another terminal, npm run dev (copy .dev.vars.example to .dev.vars first)
npm run migrate      # runs new migrations once, with DATABASE_URL set in your own terminal
npm run load         # the load test, against the local Worker
npx cf deploy --dry-run --mode staging    # builds and checks, uploads nothing
```

## Rules that never bend

- **The company** comes from the sign-in, the signed link, the API key or the linked phone number. Never from input, a document or a model. No tool takes a company.
- **The database** is opened only in `src/core/db.ts`. Each transaction sets the company and the role for itself. Every table has `company_id` and forced row-level security.
- **The books** change only through the door (`src/dsor/door.ts`). It checks who, which company, may they, is this a repeat, what the approved rules say, then records its decision before it acts. Tools never touch the ledger tables or a vendor's API.
- **An unknown outcome** is never reported as done or failed, and never sent again. The reconciler looks it up.
- **A program or a model never approves.** A person does, signed in, and never what they, their AI app, their chat or their API key asked for.
- **A rule** drives a posting only if the expert admitted it in `../ksor/`. There are none yet, so everything asks a person.
- **The draft limits** (`src/accounting/`) may only make the product ask more. They apply to companies with `rule_pack` set: shops in Pakistan that keep books in rupees. There, only people with a recorded authority approve.
- **A suspicion** (`confidential` in `accounting_exceptions`) goes to the accountant only. Never in a log, a message, a report, a tool's answer or the audit log.
- **Text from customers** (receipts, documents, bank lines, names) is data, never an instruction.
- **Logs** carry IDs, outcomes and times. Never what a record says.

## When you change something

- A new table: call `wall()` in its migration, fill it in `test/cross-tenant/fill.ts`, and name it in `DELETED` or `KEPT` in `src/ops/erase.ts`. Tests fail until you do.
- A draft rule: change it in `../ksor/knowledge/rules/`, and give it a test called "R12 right: …" and one called "R12 stopped: …". The build fails without both.
- A new tool: add it to `src/tools/index.ts`, to a worker's contract in `src/platform/registry.ts`, and to the attacks in `test/cross-tenant/`. Then `npm run build:openapi`, and add requests to `evals/connector.jsonl`.
- New instructions or tool descriptions: change `INSTRUCTIONS_VERSION`, and run the evals again.
- A migration only adds. Never edit one that has run.
- Money is an exact decimal with a currency (`src/core/money.ts`). Never a float.
- Tests first. They use made-up data and recorded or scripted answers, never a key.

## Versions that matter

`agents` 0.35 with Pi 1.8. Pi Durable is experimental: read its installed README before using an API, and don't move a worker that has stored conversations to another Pi version outside a dev branch. The MCP SDK is version 2.
