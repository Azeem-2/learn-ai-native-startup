# Runbook

For whoever is on call. Commands need `LEDGER_URL`, `OPS_KEY` and `OPERATOR` set in your own terminal. Never paste a key into a chat.

**The stop switch, for anything that looks wrong.** It stops new work at once, for one company or for all. People can still read, and work that is waiting goes on later.

```
curl -X POST "$LEDGER_URL/ops/workers/bookkeeper" -H "authorization: Bearer $OPS_KEY" -H "x-operator: $OPERATOR" \
  -H "content-type: application/json" -d '{"action":"stop","company":"*","reason":"say why in a sentence"}'
```

Use `"company":"<id>"` for one company, and `"action":"resume"` to undo it.

## 1. Someone may have seen another company's data

1. **Stop** everything (`"company":"*"`). Being down is better than leaking.
2. **Find:** which person, company, door and time. Search the logs for the correlation ID, and check `door_records` and `audit_log` for both companies.
3. **Prove it:** write a failing test in `test/cross-tenant/` before you change anything.
4. **Fix**, run the whole cross-tenant suite, then deploy with the founder's yes.
5. **Tell people:** the founder, then both companies. The founder's aims, counted from when we know (2026-12-14): stopped within 4 hours, a first picture within 24, customers told within 24 to 72, the cause written down within 7 days. **The law's own deadline comes first. Ask a lawyer before you need it, and write it here:** ______

## 2. An outcome is unknown (`alert: outcome_unknown`)

We asked an outside system to record something and got no clear answer. We never send it again by ourselves.

1. The reconciler looks it up every minute, once the request is two minutes old. Wait five minutes.
2. If it stays unknown, look in the outside system for the request's ID. Don't post it by hand.
3. Once it's clear, the next look settles it. Tell the customer what happened to that one entry.

## 3. A close is stuck

1. Open `close_status` for the month. It usually waits for a person: an open question or a request. Remind them.
2. If it waits for nobody, look at the run in the Cloudflare dashboard, under Workflows, `company_<id>_close_<month>`.
3. Start the close again. The same run carries on, and it can't post a line twice.

## 4. The model provider or AI Gateway is down

1. If only Haiku fails, Sonnet finishes the message by itself, and `usage_rows.fallback_reason` says so. If the whole provider is down, chat stops and says so. The close, the pages and approvals go on, because they use no model.
2. Check the provider's status page. Don't switch to another provider by hand: it may not be allowed to see this data, and it hasn't passed the evals.
3. Put a note on the status page (`/status`): set `STATUS_NOTE` to one plain sentence, and set it back to `off` afterwards. Changing it is a deploy or a secret update, so it needs your yes.

## 5. A bad release

1. Deploy the version before again: from its commit, the agent runs `npx cf deploy --mode production`, and you approve it. (The Cloudflare dashboard also lists a Worker's versions, with a button to go back.)
2. Migrations only add things, so the older code still runs on the newer database. If one ever doesn't, don't roll back: fix forward.
3. If the problem is a learned lesson, not the code: `POST /ops/companies/<id>/rollback` with a reason.

## 6. Other alerts in the logs

| Alert | What it means | What to do |
| --- | --- | --- |
| `job.gave_up` | A message, email or event failed eight times. You also get an email | Find the reason in `job.failed` just before it. Fix it, then do the one thing by hand, such as sending the approval link again with `request_approval` |
| `charge_unknown` | We began to report an accepted month to the payment processor, and never heard back | Look for its ID in their dashboard. Only if it isn't there, clear `reported_at` for that result |
| `committed_after_end` | An outside system saved a change after we had ended the request | Compare the two, and tell the customer. Don't post it again |
| `refund_failed` | Someone left before they accepted a month, and the payment company refused to give their first payment back. You also get an email | Find the reason in their dashboard. Often our key may not refund. Fix it and send the event again from there, or refund it there by hand |
| `left_with_credit` | Someone left after a dispute we credited. They may still have credit. You also get an email | Look at the customer's balance in the dashboard. If there is credit, pay it back by hand |
| `support_urgent` | A customer's books may be wrong, they may have seen a leak, or they can't work | Answer inside the time in the email. For a leak, start with 1 |
| `file.infected` | A file someone sent failed the virus check. It was kept apart, and nobody can open it | Tell the company's owner which day it came. It goes after a day |
| `file.scan_failed` | The scanner didn't answer, so files are refused | Check the scanner. People can still type the details |

## 9. Change the signing key

Do this if the key may have leaked, and once a year. It seals bank connections, webhook secrets and sign-on secrets, and signs links.

1. The agent writes both commands and you paste the values yourself: put the key in use now into `SIGNING_KEY_PREVIOUS`, then a new long random value into `SIGNING_KEY`. Both work from now on.
2. For each company: `POST /ops/companies/<id>/reseal`. The daily job does it too. Repeat until `left` is 0. Placeholder maps count in `left`, and they go within a day.
3. Set `SIGNING_KEY_PREVIOUS` back to `off`. Links made with the old key stop working, so do this after three days, unless the key leaked: then do it at once.

## 10. Someone lost their phone and their recovery codes

Turning off the second step opens someone's books, so check who is asking first. A message or an email is not enough.

1. Another owner of the same company confirms it, signed in to our product. If there is no other owner, call the number in the signed contract. Never a number from the message.
2. `POST /ops/companies/<id>/second-step-reset` with `user_id` and the reason: who confirmed, and how. It ends all their sessions and goes into the audit log of every company they are in.
3. They sign in with their password and set it up again. They get an email about the change.

## 11. An accountant starts, stops or is away

Only for companies that use the accountant's rules (shops in Pakistan). Nobody there can approve anything until this is done.

1. Hold the signed paper first. It stays outside this repository and the product.
2. They sign in, and the company's owner gives them the role `reviewer`.
3. `POST /ops/companies/<id>/authorities` with `user_id`, `kind` (`partner` or `alternate`), `evidence_ref` (the paper's short name, with no person's name in it) and a reason. An alternate needs `valid_until`, their last day. They may lock a month only with `may_lock`, and only if the paper says so.
4. To stop it: `POST /ops/companies/<id>/authorities/<authority>` with a reason. It stops with the next request.
5. `GET` the same address to see who holds what.

**One rule is wrong:** `POST /ops/companies/<id>/rule-suspensions` with `action: suspend`, the rule's `document` and a reason. From the next request, that rule does nothing for that company, and a person decides. The accountant withdraws it for everyone, in `ksor/`.

**A second bank account:** `POST /ops/companies/<id>/bank-accounts` with a code from 1031 to 1039, a name and a reason. Then its statements can be added on the company's own page.

## 12. A closed month is wrong

Someone asks for it on `/accounts`, with a reason and the name of a paper. Best is the owner, because the accounting partner must approve it and nobody approves what they asked for. The first closing and its reports stay. Correct the entries, do the checks again, and start the close again. The next reports are version 2. Never change a closed month in the database: it refuses.

## What to tell customers

> Between [time] and [time], [what they noticed]. Your books [are correct / need this one check]. We [what you did]. We'll write again by [time].

Say what you know and what you don't. Never guess at the cause.
