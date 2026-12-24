# Which AI may see what

> **Where this comes from.** "My decisions" is copied from the founder's decision document of 2026-12-14. Claude tidied only its layout. The rest is Claude's, from the code. The academy asks for the founder to write the policy, so the founder reads this, changes what isn't theirs, and confirms it before step 29.

## My decisions

| Information | AI access |
| --- | --- |
| Synthetic data | Allowed |
| Approved anonymized examples | Allowed |
| The transaction details a job needs | Restricted to that purpose |
| Receipts | Restricted to approved processing |
| Payroll information | Highly restricted |
| Personal identifiers | As few as possible, or hidden |
| Sign-in secrets and database keys | Never |
| Other companies' information | Never |
| Raw customer data to train a shared model | Never, unless decided otherwise |

Every AI provider is judged on privacy, how long it keeps data, security, reliability and cost. What a model says is an untrusted suggestion, never an instruction about money.

## How the code holds to it

| Rule | Where |
| --- | --- |
| Each kind of data has a list of models that may see it. A stand-in model must be on the list too | `src/router/models.ts` |
| Chats go to Haiku 5.5, and to Sonnet 5.5 when Haiku can't be reached. Photos and judging go to Sonnet 5.5 | The same |
| Emails, phones, cards, accounts and keys are hidden before a chat reaches a model. Names stay | `src/privacy/privacy.ts` |
| Payroll accounts are marked "owner only", and left out of everyone else's answers, their AI included | `src/tools` |
| A key never reaches a model: no tool returns one | `src/api/settings.ts` |
| The company comes from the sign-in, never from a model | `src/core/tenant.ts` |
| AI Gateway keeps no copy of a conversation | `src/env.ts` |

**Who may do what:** each worker's tools and data are in `src/platform/registry.ts`, and described in `as-built/platform-and-learning.md`. An API key is a viewer or a reviewer, and never approves. Customers may subscribe to the events in `src/api/webhooks.ts`, which hold IDs only.

**Still to check:** each provider's current data terms, by a person, before real data. The list is in `../../docs/security/subprocessors.md`.
