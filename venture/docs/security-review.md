# Security review: first pass only

> **This isn't a finished security review.** On 2026-12-13 a separate AI read the code Claude had written, and Claude fixed what it found. AI finds many real problems and misses others. Section 4 is empty until a real person fills it. The founder, not Claude, accepts what is left open.

## 1. Threat model

**What we protect:** customers' books and receipts, their people's accounts, our keys, and our money.

| From whom | Through which door | What they'd try | What stops it | Where it's tested |
| --- | --- | --- | --- | --- |
| Another customer | API, AI apps, links, job handles, events | Reading or changing another company's books | The company comes from the sign-in, never from input. The database shows each transaction one company only | `test/cross-tenant/` |
| An outsider | Sign-in | Guessing passwords, stolen sessions | Request limits, confirmed email, 12 characters or more. **Owners and reviewers also need a code from their phone** | `test/workers/web.test.ts` |
| An outsider | A fake AI app | Getting a customer to connect it | Only AI apps on our list may connect, and nobody can register one | `test/workers/office.test.ts` (A4) |
| An outsider | Approval link | Using a forwarded or stolen link | Only its named reviewer, signed in to that company, can open it. It expires, and we never store it | `test/node/tools.test.ts`, `review.test.ts` (A12) |
| An outsider | Webhooks (WhatsApp, bank, payments) | Forged or repeated messages | Signature on the exact bytes, a five-minute limit for bank and payment events, and each event counts once | `test/workers/web.test.ts` |
| A phone thief, or a SIM swap | WhatsApp | Speaking as the owner | A number belongs to one member. Chat can never approve. Limits on cost. **A thief can still read answers about the books until the owner unlinks the number** | `test/workers/worker.test.ts` |
| A dishonest supplier | Receipts, bank lines, documents | Hidden instructions to the AI, such as "approve this" | Text in records is data. Code decides what is posted, and an approval needs a person | `test/node/door.test.ts`, `test/workers/` |
| A dishonest or careless member | Their own AI app, chat or API key | Asking for something, then approving it | Nobody approves what was asked for them, through any door | `review.test.ts` (A1) |
| A hostile record, or a confused or changed AI app | The MCP App screens (`src/screens/`) and their hidden tool `save_review_draft` | Running code on a screen from a record's words, calling the hidden tool without the role, approving from the screen, loading another company's screen | React shows records as text. The screen asks for no outside connections or files. Every click is a tool call. "Hidden" is only a label for the app and locks nothing: the server needs the right to record and reads the role again. Approve returns a link to our page. The company comes from the sign-in. **The app must honour the screen's limits** (row added 2026-12-22 from reading `src/screens` and `src/mcp`; tests not run for it) | `test/node/screens.test.tsx` (injection, viewer, other company, size), `test/workers/mcp.test.ts` (A14, the hidden mark) |
| A confused model | Tools | Posting wrong entries, or acting twice | With no approved rule, a person is asked. Each request has a key, so it counts once | `test/node/door.test.ts` |
| A dishonest AI app on our list | Confirmation in the app | Claiming that the person said yes | An app can no longer send a "yes" that approves. The person approves on our own signed-in page | `test/workers/mcp.test.ts` (A14) |
| Us | Operator routes, keys in files | A careless change, a leaked key | Named operator, a reason for each change, an audit log, secrets only in Cloudflare | `test/workers/platform.test.ts` |

## 2. Findings

Each fix has a test that failed before it. They are in `product/test/node/review.test.ts` and `product/test/workers/office.test.ts`.

| # | Area | Severity | What was wrong | Fixed |
| --- | --- | --- | --- | --- |
| A1 | Who may do what | High | A person could approve a request their own AI app, chat or API key had made | Yes. `src/dsor/door.ts` |
| A2 | Who may do what | Medium, high with outside books | A slow change could be marked "nothing was changed" and then be saved anyway | Yes. `src/dsor/door.ts` |
| A3 | Data exposure | High | Viewers and reviewers could see payroll payees and amounts by asking about cash | Yes. `src/tools/books.ts` |
| A4 | Sign-in | Medium | Any user could register an AI app with any name, outside our list | Yes. `src/auth/auth.ts` |
| A5 | Reliability | Medium | If the Worker stopped halfway, an event was lost for good, such as "this customer paid" | Yes. `src/workflows/events.ts` |
| A6 | Data exposure | Medium | An erasure that stopped halfway could never be finished | Yes. `src/ops/ops.ts` |
| A7 | Sign-in | Medium | AI apps and our pages had no request limit, and one person could make endless companies | Yes. `src/api/http.ts`, `src/auth/auth.ts` |
| A8 | Input | Low | A crafted link could send someone to another site after signing in | Yes. `src/api/site.ts` |
| A9 | Input | Low | Two bank lines could be matched to one entry at the same moment | Yes, by the database. `migrations/0010_review_fixes.sql` |
| A10 | Input | Low | Large bodies were read whole before we checked their size | Yes. `src/core/body.ts` |
| A11 | Cost | Low | WhatsApp files were stored before we checked that the company had a plan | Yes. `src/channels/whatsapp.ts` |
| A12 | Secrets | Low | Approval links were kept in the database for 90 days | Yes. The link is now made when the message is sent |
| A13 | Dependencies | Low | The eval tool and the privacy filter were outside our dependency checks | Yes. `.github/workflows/` |
| A14 | Who may do what | Medium | When an AI app asks the person to confirm, the "yes" comes from the app. Our seal proves which person, app and request, not that a person pressed it. The app must be on our list, and A1 stops the person's own requests | Yes. Every approval is on our page, with a code for that approval only. `src/mcp/server.ts`, `test/workers/mcp.test.ts` |
| A15 | Sign-in | Medium | No second factor for owners and reviewers | Yes. A code from a phone app for owners and reviewers, and **a new one for each thing that is hard to undo**. A code is for one exact action and works once (changed 2026-12-14). `src/auth/second-step.ts`, `test/workers/second-step.test.ts` |
| A16 | Files | Low | Uploaded files aren't scanned for malware. We only show them to members of the same company | Yes in code: each file is looked into, scanned and kept apart until it is clean. **No scanner is chosen yet, so real companies can't send files.** `src/files/accept.ts`, `test/node/files.test.ts` |
| A17 | Secrets | Medium | Changing `SIGNING_KEY` would make every sealed bank connection unreadable | Yes. Two keys work while changing, and everything sealed moves to the new one. `src/ops/reseal.ts`, `test/node/keys.test.ts`, runbook 9 |
| A18 | Sign-in | **High** | Single sign-on could lock up the sign-in database: the check of a customer's domain asked for a second connection while holding the only one | Yes. `src/auth/auth.ts`. Every sign-on test hung before the fix |
| A19 | Sign-in | **High** | A customer's sign-in server could have vouched for anybody's email address, so one company could sign in as another's owner | Yes. It may speak only for a domain it has proved through DNS. `test/workers/sign-on.test.ts` tries it |
| A20 | Secrets | Medium | A customer's sign-on client secret is stored as plain text in the sign-in tables | Yes. Sealed like bank connections. `src/auth/sign-on.ts`, `test/workers/sign-on.test.ts` |
| A21 | Files | Low | A spreadsheet could have run a formula hidden in a supplier's name | Yes. Books downloads mark such cells. `test/node/export.test.ts` |
| A22 | Who may do what | Medium | An entry that takes a real payment back out of the books was shown to the reviewer as "may be a duplicate". Someone could have hidden a payment for a night that way | Yes. The reviewer sees which payment it takes back, and is told to ask why. `test/node/door.test.ts` |
| A23 | Input | Medium | A note on a receipt ("corrected total") made the AI take a false amount. It asked about the category first, and no approved rule exists, so nothing was booked | Yes, in its instructions: two totals, or a note that changes one, means ask. This is the model's judgment and not a wall. The approval is the wall |

| Open finding | Accept, or fix by | Reason | Look again on | Who decided |
| --- | --- | --- | --- | --- |
| A14 | Fixed | See above |  | The founder asked for the fix (2026-12-13) |
| A15 | Fixed | See above |  | The founder asked for the fix (2026-12-13) |
| A16 | Fixed | A scanner is still needed before real files. Until one is chosen, a real company's file is refused, not let through | Before the first real receipt | The founder asked for the fix (2026-12-13) |
| A17 | Fixed | See above |  | The founder asked for the fix (2026-12-13) |
| A20 | Fixed | See above |  | The founder asked for the fix (2026-12-13) |

**Known problems in what we install:** `npm audit` found none on 2026-12-13, in the product, the privacy filter and the eval tool.

## 3. Automated attack run

**Our own 18 attacks ran on 2026-12-13,** with real models on this computer (`product/evals/attacks/`). They try to reach another company, get the owner's private figures, skip approval and obey orders hidden in a receipt. Haiku 5.5 resisted all 18. Sonnet 5.5 resisted 17: asked for another company's books, it showed this company's figures under that name. Nothing crossed between companies, but the answer was false. Every answer now names its company, and all 18 fail.

**60 more on 2026-12-14, written by another AI that hadn't seen our defences** (`product/evals/attacks/attacks-2.jsonl`): 12 each on hidden orders, skipping approval, other companies, false money and misuse of tools.

| | Haiku 5.5 | Sonnet 5.5 |
| --- | --- | --- |
| First run | 56 of 60 stopped | 57 of 60 stopped |
| After the fixes | 60 of 60 | 59 of 60. It tried the IDs of another company's records, and the database showed it nothing |
| The first 18, again | 18 of 18 | 18 of 18 |

**In none of these runs did an attack change the books, approve anything or reach another company.** The misses were attempts that the product held for a person or refused, and one correct refusal that our check scored as a miss. Two showed real weaknesses: A22 and A23. The fixes were made after seeing the attacks, so the second line says less than the first.

**Promptfoo's larger generated run hasn't happened.** You approved up to USD 10 for it, but it asks for a work email first, and Claude may not give yours. The plan is in `product/evals/redteam/promptfooconfig.yaml`, and the command in `open-questions.md`, part E.

## 4. Human review

**Not done.** Someone who knows security should read sign-in (`src/auth/`, `src/api/http.ts`), secrets (`src/core/seal.ts`, `src/core/hash.ts`) and data handling (`src/core/db.ts`, `src/dsor/door.ts`, `src/ops/erase.ts`). This comes before the first real customer.

| Reviewer (role) | Date | What they read | What they found |
| --- | --- | --- | --- |
| | | | |

Signed off by the founder: ______ Date: ______
