# Security questionnaire

Short answers with their evidence. **"No" is an honest answer.** Don't send it before the product is deployed and the blanks are filled.

| Question | Answer | Evidence |
| --- | --- | --- |
| How is our data kept apart from other customers'? | Every table has the company's ID and forced row-level security, set for each transaction | `product/src/core/db.ts`, `product/test/cross-tenant/` |
| How do you know that works? | Tests attack every store and door, and fail when the wall is removed | `npm run test:walls` |
| Who can approve a change to our books? | A signed-in person with the reviewer or owner role, and never their own request. Never AI | `product/src/dsor/door.ts`, `product/test/node/door.test.ts` |
| How fast do you tell us about a leak? | Without delay. We aim for 24 to 72 hours after we know, or sooner where the law says so | `product/docs/runbook.md` |
| Who reviewed the code? | An AI so far. A person hasn't yet | `security-review.md` |
| Is there an audit trail? | Yes. Owners can read their own | `audit_log`, `door_records` |
| Is data encrypted in transit and at rest? | In transit, yes. At rest, by our providers. Connection secrets also by us | `product/src/core/seal.ts`, providers' own pages: ______ |
| Do you train AI on our data? | We don't train models. Lessons from your corrections stay in your company, and an owner approves each one | `product/src/learning/` |
| Which AI providers see our data? | See the list | `subprocessors.md` |
| Do you mask personal data? | Emails, phones, cards, account numbers and keys in every chat message, before a model sees it. Names too, in search and learning, with a filter that found 79% in our test. It isn't anonymization | `product/docs/privacy-filter-eval.md` |
| How long do you keep data, and how is it deleted? | See the two documents. We give you a record of each deletion | `product/docs/stores.md`, `product/docs/deletion.md` |
| Do you support single sign-on? | Yes, OpenID Connect and SAML, for one proved domain. Tested with a made-up server only. Passwords still work beside it, and there is no SCIM | `product/src/auth/sign-on.ts`, `docs/product/sign-on.md` |
| Can we take our data out? | Yes. An owner downloads entries, bank lines and receipts at any time | `product/src/api/export.ts` |
| Second factor? | Yes, for owners and reviewers: a code from a phone app at sign-in, and a new one for each approval or other action that is hard to undo. Tested with made-up people | `product/src/auth/second-step.ts` |
| Have you had a penetration test? | No. One is planned before any real customer's data, and no serious finding may stay open | |
| SOC 2, ISO 27001? | No | |
| Backups and recovery time? | Neon keeps a history to restore from. We aim to be back in 4 hours and lose at most 24 hours. The restore hasn't been tried | `product/docs/restore-drill.md` |
| Do you have an incident process? | A runbook. It hasn't been drilled | `product/docs/runbook.md` |
| Insurance? | No. Quotes to ask for: professional indemnity, technology errors, and cyber | |
