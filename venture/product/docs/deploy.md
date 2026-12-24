# Deploying

Each deploy needs the founder's yes. Staging is `ledger-desk-staging`, on the free plans, with the Neon branch `dev`. Production doesn't exist yet.

## Where staging stands, 2026-12-24

The seventh deploy has every change up to that day and database changes 0013 to 0015. After it, made-up February (57 seconds) and January (55 seconds) closed with the right income and spending, and the real Claude read the books and followed January's close. CI first ran later that day, when the code was committed, and passed after fixes to its setup and to two tests. No product code changed.

## The first six, up to 2026-12-14

Deployed six times, to `https://ledger-desk-staging.translate-worker.workers.dev`, with made-up companies only. The sixth, on 14 December, has every change up to that afternoon and database change 0012. Only one change of wording is newer: how a close describes its last look. Each later deploy needs a new yes.

- **Checked after the sixth:** one made-up month closed in 126 seconds, income and spending right. One shop paid with Stripe's test card, and its plan turned on. The real Claude answered from the books, with no screen when asked for words only.
- **The old version kept answering for a few minutes after the sixth.** The main object that does the work was still running it, so a page that exists answered "There is no such page". Wait about five minutes before you check a deploy, and don't deploy while people are working.
- **Checked after the fifth:** three made-up months closed in 52 to 91 seconds, one with its waiting requests made stale on purpose. Income and spending were right in all three. Then ChatGPT ran a fourth close, also right.
- **Checked there before:** sign-up, the second step, invitations, the books, a bank import, an AI app's connection, and a whole month closed in 76 seconds, with the owner answering and the reviewer approving. Company B saw nothing of company A.
- **The free plan's 10 milliseconds.** Cloudflare stops a plain request after 10 ms of computing, and ours to `/mcp` used 31 in the middle and 133 at most. Steady use was cut off with error 503. So with `WORK_IN=object` the Worker hands each request to a Durable Object (`src/desk.ts`), which may use 30 seconds on every plan. **Measured after the second deploy: of 300 steady requests, none cut off.** Our own limit of 120 a minute for each person refused 56 of them, as it should. The Worker itself now uses about 1 ms.
- **What that costs:** nothing on the free plan, up to 100,000 object requests a day. After that requests fail until midnight UTC, and no bill comes. On the paid plan set `WORK_IN=worker`, because one object does one thing at a time.
- **Not moved:** queue messages, timers and workflows. They also go over 10 ms, and each one seen so far finished. Watch for `exceededCpu` in the logs.
- **The worker's own chat doesn't answer there,** because AI Gateway has no credit. It was tested on this PC with the founder's key.
- The queue `ledger-desk-staging-dead` had to be made by hand before the first deploy: `cf queues create`.
- Missing: the `Strict-Transport-Security` header. Add it with the real domain.

## Before the first one

1. **Neon:** one project, with branches `production` and `dev`. Run `npm run migrate` as the owner role, with `DATABASE_URL` set in your own terminal. It runs each new file once and keeps a record. Then `npm run logins -- STAGING` makes two logins: one that may only become `app_worker` or `data_eraser`, and one for the sign-in tables. Neither owns a table. Their addresses go to `.env.neon`, which git ignores, and are never shown.
2. **The real address** in `cloudflare.config.ts` (`BASE_URL`), the sender for email, and a domain set up for sending.
3. **Secrets.** The agent writes each `cf workers secrets update <NAME>` command, and you run it and paste the value yourself. The list is in `cloudflare.config.ts`. Use `off` for what isn't ready, such as `SIGNING_KEY_PREVIOUS` and `FILE_SCANNER_KEY`. While `EMAIL_FROM` is off no email is sent, and while the scanner is off no real company can send a file. `BETTER_AUTH_SECRET`, `SIGNING_KEY` and `OPS_KEY` are long random values, different in staging and production.
4. **AI Gateway:** one for each of staging and production, with a spending limit.

5. **Where it runs:** `placement` in `cloudflare.config.ts` must name the database's region. One request makes many trips to the database.

## Test payments on staging: on since the sixth deploy

Stripe's sandbox only, so no real money can move: the code refuses a live key on staging. What was set, and what production will need with its own live values:

1. `node --env-file=.env.stripe scripts/stripe-setup.ts` finds the test price and prints its ID.
2. In Stripe, an address for events: the site's own address, then `/webhooks/payments`, with only `checkout.session.completed`, `invoice.paid` and `customer.subscription.deleted`.
3. Three secrets: `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID` and `STRIPE_WEBHOOK_SECRET`, which Stripe shows when you add the address.

## Fill staging with made-up companies

`node scripts/staging.ts setup` signs up made-up people through the real pages, turns on their second step, and fills three months of books. `node scripts/staging.ts close 2026-03` then closes a month and compares its income and spending with what the made-up books must say. Add `stale` to make the waiting matches go out of date first. `node scripts/staging.ts token reviewer-a` connects an AI app and keeps its token for 15 minutes, for the evals. The first lines of the script say what it needs.

## Each time

- [ ] CI is green on this commit
- [ ] `npx cf deploy --dry-run --mode staging` builds
- [ ] `npm run migrate` on a Neon branch first, then on staging. `-- --list` shows what is new
- [ ] The privacy notice and `security/subprocessors.md` still match what this release sends where
- [ ] `security/security-page.md`, `security/questionnaire.md` and `security/framework-review.md` still say what this release does
- [ ] A change to tools, prompts or models: the evals ran, and their numbers are written down
- [ ] If a reason's words or a rule changed: requests already waiting go stale, and the close asks for them again. Tell reviewers
- [ ] Deploy to staging, close a made-up month **and check its figures**, then production with the founder's yes

## The privacy filter

Off by default. `PRIVACY_FILTER=on` adds its container, and building it needs Docker on the computer that deploys. While it is off, document search and learning stop and say so, and never send text that should have been masked.
