# First price

> **Draft by Claude, not validated.** No interview, customer or expert stands behind it. The founder changes it, decides and signs it.
> In Pakistani rupees, at PKR 277.26 to the dollar (2026-12-13). The price and the rule are the founder's. The costs are the founder's planning figures of 2026-12-14. **Nothing here is measured, and there is no written quote.** One accountant's fee has been reported (below).

**The price to test: PKR 9,000 (about $32) a month, charged only for a month the customer accepts.** Sales tax, if it applies, goes on top. For one entity, one bank account, one currency and up to 100 bank lines. No buyer has heard it.

| One customer, one month | PKR |
| --- | --- |
| Price | 9,000 |
| Review, one fixed fee | 2,500 |
| Support | 500 |
| Models | 300 |
| Payment fee, 3% | 270 |
| Servers | 200 |
| **Left** | **5,230 (58.1%)** |

**Your rule: keep at least half.** That leaves PKR 4,500 for everything, so review can cost up to PKR 3,230 before the rule breaks. **A reviewer who asks 4,000 breaks it,** and leaves 41.4%. Rework isn't counted.

| Assumption | Value | Label | Where it comes from |
| --- | --- | --- | --- |
| Review, as in the table above | PKR 2,500 a month | **Guessed** | A planning figure. Get three written quotes |
| Review, the one fee reported | PKR 7,500 a month up to 100 lines | **Quoted** (one fee, reported by the founder on 2026-12-14; no written quote on file) | `unit-economics.md` |
| Review for each close | 45 to 60 minutes | **Guessed** | Time the expert |
| Models | PKR 300 (about $1) | **Guessed**, and probably high | 45 test questions on Haiku cost about $0.03. That is measured, but on test questions and not on a close |
| Support and servers | PKR 500 and 200 | **Guessed** | Planning figures. Compare with the first bills |
| Payment fee | 3% | **Guessed** | A planning figure. No payment company is chosen |
| A competitor's price | PKR 5,000 a month up to 100 transactions | **Quoted** (advertised, not offered to us) | `founder-answers.md` 1.11 |
| What people pay now | ______ | Not known | **Quote** your interviews, by ID |

**The cost line that matters most: review.** With the reported fee of 7,500 and the other lines unchanged, a customer costs 7,500 + 500 + 300 + 200 + 270 = PKR 8,770, so review is 86% of it and PKR 230 is left.

**How to test it:**

1. Ask three accountants for a written price for the same made-up month: minutes, rework and sign-off.
2. Time one supervised close.
3. Compare with the limit: at PKR 9,000, keeping half allows PKR 3,230 for review. Above that, change the price, the scope or how much a person checks.

**What could make this price wrong:** you found a provider in Karachi advertising PKR 5,000 a month for up to 100 transactions. Look for what providers in Lahore ask. A shop will ask why yours costs almost twice as much. At PKR 5,000 with the same costs, only 27% is left, so your rule fails.

The product uses PKR 9,000, in Stripe's test mode only (`../product/src/billing/plans.ts`). The sums in dollars at the academy's example rates are in `../toolkit/cost-model/`.
