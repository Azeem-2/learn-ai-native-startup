# What was tried with payments

By Claude on 2026-12-14, in the founder's Stripe **sandbox**, with a made-up shop, Stripe's test card and Stripe's test clock. The product's own code, against a throwaway database on this PC. **No real money, customer or company.** The founder approved it (decision document, 1.6).

To run it again: `node --env-file=.env.stripe scripts/stripe-setup.ts`, then `scripts/stripe-try.ts`, alone, with `--fails` or with `--leaves`.

## A shop that stays two months: all of it worked

| Moment | What happened |
| --- | --- |
| No plan yet | New work can't start |
| Signing up on Stripe's page | PKR 9,000 paid that day. New work can start, and the PKR 9,000 is kept as the shop's credit |
| A second sign-up | Refused, so nobody pays twice |
| Two months accepted | Both reported, each once |
| One of them disputed, and we agreed | PKR 9,000 more credit |
| A month later | An invoice for PKR 18,000. **The card paid PKR 0:** the first payment covered one month, and the dispute the other |
| Cancelling | New work stops. Nothing goes back to the card, because a month was accepted. We are asked to check for credit left over |

## A shop whose card fails in the second month: all of it worked

| Moment | What happened |
| --- | --- |
| Two accepted months, and a card that fails | The invoice was PKR 18,000. The first payment covered half, and PKR 9,000 stayed open. Stripe tried twice |
| Three days after the invoice | New work stops. What is already running goes on |
| They pay with another card | PKR 9,000 paid, and new work can start again |

We moved the shop's end date by hand for the second line, because Stripe's test clock doesn't move ours.

## On the test site, over the internet: it worked

On 14 December a made-up shop on staging pressed Pay, and paid PKR 9,000 on Stripe's own page with the test card. Stripe told our site, every message was delivered, and the billing page said "Standard, paid until 2027-01-17". That is a month and three days: the three days are the time a late payment gets.

## A shop that leaves before accepting a month: stopped at the refund

Everything up to leaving worked. Then Stripe refused the refund: **our sandbox key isn't allowed to make refunds** (`more_permissions_required`). The code for the refund is tested with a stand-in only.

**You, once:** in the Stripe sandbox, Developers → API keys → "Ledger Desk staging" → Edit → set **Refunds** to Write. Then Claude runs `--leaves` again. The live key will need the same.

**What it taught us:** nobody would have heard about a refused refund. Now you get one email, the runbook says what to do (6), and the refund happens when Stripe sends the event again. Test: `test/node/billing.test.ts`.

**Not tried:** a real card, tax on the invoice, and a payment company that serves Pakistan.
