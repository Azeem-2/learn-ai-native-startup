# Load report

## On this computer, 2026-12-13

The full numbers are in [`test/load/reports/local.md`](../test/load/reports/local.md). Eight made-up companies started a close at the same moment, each one twice, through the real Worker over HTTP (`cf dev`). Their questions were answered and their entries approved while the others ran.

- **Held:** all 8 months closed and were signed off. 232 requests, none failed. Nobody saw another company's supplier, every bank line was posted once, and each double start made one close. All 8 companies were then erased.
- **What broke first: the database connections.** An approval opened 17 connections, one after another, because each transaction opened its own. On a real network each one costs several trips to the database. Now the transactions of one request share a connection, which carries neither the company nor the role to the next one (`test/node/db.test.ts`: the test failed at 17, and passes at 1).
- **Nothing here says how fast it is.** The local database runs one statement at a time, and this PC's Worker runtime takes about two seconds to open a connection under load.

## On staging: not run

It needs a deployed staging Worker, a Neon branch and the founder's yes. The pilot's real volume isn't known yet, so "ten times the pilot" can't be worked out. Model cost: none, since the close uses no model. A run of conversations would cost money, and needs its own estimate and cap.

```
npm run load -- --companies 60 --lines 40
```
