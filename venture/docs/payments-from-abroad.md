# Being paid from other countries

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.
> Claude doesn't know where your company is or will be registered, and rules change. Read the official page each time and write the date. A local accountant confirms it.

| Question | Where to look | Answer, with the date |
| --- | --- | --- |
| Can a company registered in Pakistan open an account with Stripe? | [Stripe: countries](https://stripe.com/global) | Not on the list on 2026-12-13. So the first payments are a bank transfer against an invoice, and you choose a processor after the first paid pilot |
| If not, which processors do serve it? | Your central bank's list of licensed payment companies, then each one's own page | To ask: Safepay for cards, PayFast, JazzCash and Easypaisa. **None is confirmed** |
| Which currencies can I charge in, and which reach my bank? | The processor's page about payouts | ______ |
| What does a foreign card cost, with conversion? | The processor's price list | Planned with 3%. ______ |
| How long until the money arrives? | The same | Planned with 2 to 5 working days. ______ |
| Do I need papers for money from abroad? | Central bank, or your own bank | ______ |
| Do I add tax for a customer in another country? | The tax office, then the accountant | ______ |
| Am I allowed to serve customers in ______? | Sanctions lists, and each supplier's supported countries | ______ |

**If cards aren't possible where you are:** a bank transfer against an invoice works for the first ten customers. An operator then turns the plan on by hand (`POST /ops/companies/<id>/plan`).

**In the product,** the payment company is behind one file (`product/src/billing/payments.ts`), so another can replace Stripe without touching the rest.

## What was tried with Stripe

Two made-up shops in your sandbox, on 13 and 14 December, with Stripe's test card. **No real money.** The first try found five mistakes that our stand-in for Stripe had hidden, all fixed:

1. Stripe sends no invoice at sign-up when nothing is due that day. We waited for one, so a customer who signed up never got their plan.
2. An invoice is for the month just ended. We read it as the end of what they had paid for, and would have locked out a paying customer three days later.
3. The last invoice, paid after cancelling, turned the plan on again for free.
4. A company could sign up twice, and pay twice for each month.
5. An event from another product on the same Stripe account made our address for events fail.

The second try was for the new plan, with the first month paid at sign-up. What happened, and what is still missing: `product/docs/payments-test.md`.
