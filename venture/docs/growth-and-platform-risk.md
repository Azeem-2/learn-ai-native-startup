# Growth, and what if a platform shut us out

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.
> Write your own guess first, in step 45's `NOTES.md`: the loop you believe in, and the platform you would least like to lose.

**When to act** is in `moat.md`: over 50% of new customers from one platform for three months, or over 70% of important AI work with one provider and no tested stand-in.

## 1. Loops

**None turns today.** There are no customers.

| Loop | How it would turn | It turns when | Today |
| --- | --- | --- | --- |
| Accountants bring clients | Reviewer signs a month → sees it took less time → brings another client | At least 1 in 4 new customers comes from a reviewer | 0 customers |
| Corrections make the next month easier | A person corrects → a lesson is drafted → the owner approves → fewer questions | Questions for each close fall for three months | No data |
| A directory sends people | More use → a better listing → more people | Customers who say they found us there | Not listed |

**No network effect.** One customer's records never help another, by design. Only a rule the expert approves, with nobody's data in it, can be shared.

## 2. The platform is gone tomorrow

| | If Claude or ChatGPT shut us out | If QuickBooks or Xero did |
| --- | --- | --- |
| **Does it still run?** | Yes: our site, WhatsApp, email links and the API. The model can be another one, after running the tests again | Only companies whose books are with us. The others can read what we kept |
| **May we write to our customers?** | Yes. They have accounts with us and we bill them | Yes, the same. Check the marketplace's terms |
| **Revenue left after 30 and 90 days** | No revenue yet | No revenue yet |
| **The first week** | Email everyone how to use the site and WhatsApp. Move the model route | Stop writing at once. Settle unknown outcomes by hand. Offer our own books |

**The quiet risk is Cloudflare and Neon:** everything runs there. A copy of the database somewhere else is the first thing to add. And **WhatsApp belongs to Meta**: if a number is blocked, people use the site.

## 3. Rehearsal

| What | Result |
| --- | --- |
| In our tests: a company turns all AI apps off, then closes its month through the site and the API | **Works** (`product/test/workers/cut-off.test.ts`), with no model asked |
| On staging, with a made-up company | **Not done.** Needs a deploy |
