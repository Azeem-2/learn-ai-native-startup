# Deleting a customer's data

A customer asks by email or in the product, and an owner of the company must be the one asking. A person here checks that, then runs one of:

```
node scripts/delete-company.ts --company <id> --confirm <the same id> --reason "Asked for on ..."
node scripts/delete-conversation.ts --company <id> --user <user id> --channel whatsapp --reason "..."
```

Both need the operator key in your terminal. They stop the company's work first, delete from every store in `stores.md`, count what is left in each one, and print the proof. The proof is also kept in `erasures`. Running one again after it stops halfway is safe.

**What stays, and why**

| What | Why |
| --- | --- |
| The shape of the case file: IDs, kinds, times and the rules relied on, with no words | History is never rewritten, and it shows that work was done properly |
| `billable_results`: which months were accepted, when, and the price | Invoices need a record. **An accountant must say how long** |
| The erasure record itself | It is the proof |

**What we can't delete:** copies in WhatsApp, in an AI app the customer connected, and at the payment processor. Model providers' short-term records, Cloudflare's record that a run happened and Neon's backups go when their own time limits pass. The proof lists these each time, so nobody is told that everything is gone.

**How long we keep things after a customer leaves** is the founder's decision (step 30, prompt 5), with a professional's advice on what the law requires. Until then the code's defaults apply: see `RETENTION` in `src/ops/keep.ts`.

**Tested:** `test/cross-tenant/erase.test.ts`, the cross-tenant suite, and the load test, which erased its 8 made-up companies through the real operator route on 2026-12-13. Not yet run against Neon or a deployed Worker.
