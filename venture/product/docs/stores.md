# Every store that holds customer data

Written by Claude from the code on 2026-12-13. `test/cross-tenant/` fills and attacks every store marked with a test, and one test fails if a new table isn't covered. Retention times follow the founder's decisions of 2026-12-14. A lawyer checks them.

## Our own stores

| Store | What it holds | Tenant key | How it is deleted |
| --- | --- | --- | --- |
| Neon: the books (`accounts`, `periods`, `entries`, `entry_lines`, `bank_lines`, `documents_received`, `external_matches`) | The ledger, bank lines, links from entries to receipts | `company_id`, forced row-level security | `delete-company.ts` |
| Neon: the door's records (`proposals`, `door_records`, `approval_links`) | What was asked, decided and done. Links are stored as hashes | `company_id`, forced RLS | With the company. Links 30 days after they expire |
| Neon: the case file (`matters`, `case_records`, `case_texts`, `questions`) | What happened in each close, and who said what. Words are only in `case_texts` and `questions` | `company_id`, forced RLS | Words are deleted. The shape (IDs, kinds, times) stays, with an erasure record |
| Neon: the accountant's work (`review_authorities`, `statement_imports`, `accounting_exceptions`, `closing_checks`, `period_reopenings`, `rule_suspensions`) | Who may approve and until when, which statement files came in, open points with their amounts, the 18 checks, why a month was opened again, stopped rules. An open point can hold a **confidential suspicion** that only the accountant sees | `company_id`, forced RLS | With the company |
| Neon: messages in and out (`inbox`, `outbox`, `webhook_endpoints`, `webhook_deliveries`) | Event IDs, what to send, delivery results | `company_id`, forced RLS | With the company. After 30 or 90 days |
| Neon: people and keys (`phone_links`, `phone_codes`, `api_keys`, `connections`, `access_reviews`, `audit_log`) | Linked numbers, hashes of keys and codes, sealed connection secrets, who did what | `company_id`, forced RLS | With the company. Codes after a day, the audit log after 365 days. How often an AI app read the books (`app_reads`): counts only, 90 days |
| Neon: usage and money (`usage_rows`, `assignments`, `billing_accounts`, `billable_results`, `disputes`, `close_jobs`) | Counts, costs, IDs. No words from customers, except the reason for a dispute | `company_id`, forced RLS | With the company, except `billable_results`, which is kept as a record of invoices |
| Neon: a company's own sign-in (`auth.ssoProvider`) | Its domain, its sign-in server's address, and for OpenID Connect a client secret, sealed with our key | `organizationId`. No row-level security on the sign-in tables | With the company, or when an owner removes it |
| Neon: `feedback` | What members wrote to us, with card numbers and the like masked, and how urgent it is. Names can still be in it | `company_id`, forced RLS | With the company |
| Neon: learning (`experience`, `dreams`, `lesson_candidates`, `releases`, `memory`, `company_skills`) | Masked examples and the lessons people approved | `company_id`, forced RLS | With the company. Examples after 365 days |
| Neon: documents and search (`customer_documents`, `passages`) | The company's own documents, with personal data masked in the search copy | `company_id`, forced RLS | With the company |
| Neon: `privacy_maps` | Which placeholder stands for which person. Personal data itself | `company_id`, forced RLS | After 24 hours, or with the conversation |
| Neon: `erasures` | The proof of a deletion: counts, who asked and when | `company_id`, forced RLS | Kept |
| Neon: the sign-in tables (schema `auth`) | Names, email addresses, password hashes, second-step secrets and recovery codes (encrypted), sessions, AI-app connections, company sign-on settings | Organization ID. **No row-level security**: only the sign-in role can read this schema | With the company. A person who is also in another company keeps their account |
| R2 files | Receipts, documents, close reports. A file that isn't checked yet, or failed the check, waits in `quarantine/` for at most a day | Keys start with `company/<company>/` | With the company |
| Durable Objects: `Conversation`, `ReviewDraft` | A person's chat with the worker, and a half-finished review | The object's name holds the company and the person | A chat by itself after 30 days without a message. A review after 45 days. Or `delete-conversation.ts`, or with the company |
| Durable Objects: `Coordinator` | Stop switches, rate counts. No customer content | Company ID inside | With the company |
| Durable Objects: `Desk` | Nothing. It only does the computing for a request (`src/desk.ts`) | None needed: it keeps no data between requests | Nothing to delete |
| Workflows | Runs: IDs, counts and short messages. No bank-line text | The run's ID holds the company | Running ones are ended. Cloudflare keeps the record of a run until its own limit |
| Worker logs | Event names, IDs, outcomes and times. No customer content: a canary test checks | Company ID in the line | Cloudflare's own log retention |

## One store with no tenant key

**`knowledge_passages`** holds the expert's approved rules, and no customer data. Every company reads the same rows and the app can't write them. A test names it as the only exception, and adding another needs the founder's yes.

## Places outside our control that customer text passes through

| Where | What goes there | What we can't do |
| --- | --- | --- |
| Model providers, through AI Gateway | What a task needs (see `personal-data-flows.md`). Our gateway is set to keep no copy | Delete their short-term records |
| WhatsApp (Meta) | Messages people send us and our answers | Delete Meta's copy |
| The customer's own AI app (Claude, ChatGPT) | Whatever our tools return to it | Delete their chat |
| Email delivery (Cloudflare) | Addresses, and links with no details of the request | Delete a sent message |
| The payment processor | Company ID and the number of accepted closes | Delete invoices it must keep |
| Neon backups | Everything in the database, until the restore window passes | Remove one company from a backup |
