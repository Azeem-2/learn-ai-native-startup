# Cleanup

Deployed on 2026-12-14 on Cloudflare's free plan with made-up rows, tried, photographed and deleted the same hour. The founder approved it. The account already had a notification at $10 of spending.

| Resource | Name | How it was deleted | Checked |
| --- | --- | --- | --- |
| Worker, with its counter (a Durable Object) | `ledger-desk-toolkit` | `npx cf workers delete ledger-desk-toolkit` | Gone from `cf workers list`. Its address answers 404 |
| Worker secret | `DATABASE_URL` | Went with the Worker | |
| Neon database | `toolkit`, on the `dev` branch | `DROP DATABASE toolkit` | Not in the list of databases |
| Neon roles | `toolkit_login`, `toolkit_worker` | `DROP ROLE` | Not in the list of roles |
| Billing notification | | Kept: it protects the whole account | |

The step asks the founder to delete these by hand, one at a time. Here Claude did it, because the founder's yes covered "deploy, test, screenshot, delete". Deploy it again if you want to practise that part.

## What it answered while it was up

- `/count/bakery` twice, then `/count/florist`: 1, 2, then 1. Each company has its own counter.
- `/rows` as the bakery: its two rows. As the bakery, asking for the florist's: none. With no company: none.

[The picture](../../../step-05-the-cloud-in-an-afternoon/cloud.png) shows `/rows` as the bakery.

## A note on FORCE

The README asks you to see each test fail with `FORCE ROW LEVEL SECURITY` removed. Here the Worker uses a role that doesn't own the table, so ordinary row-level security already applies to it and removing `FORCE` alone breaks nothing. `BREAK_RLS=1 npx vitest run` removes the wall completely, and all three tests fail. `FORCE` still matters: it covers a script that connects as the owner.
