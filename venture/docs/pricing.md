# Pricing

> The founder's decision of 2026-12-14. **No buyer has confirmed the price.** The code runs in Stripe's test mode only.

**PKR 9,000 a month, charged only for a month the customer's reviewer accepts.** It is a monthly plan and a charge for an accepted result at the same time.

| When | What happens | Who pays |
| --- | --- | --- |
| They sign up | They pay the first PKR 9,000. Work starts when the payment has arrived | The customer |
| Their first accepted month | That first payment pays for it. Nothing new is charged | Nobody |
| Each later month they accept | PKR 9,000 goes on that month's invoice | The customer |
| A month they don't accept | Nothing | Nobody |
| They leave before accepting any month | The first payment is returned the way it was paid | Us |
| An invoice isn't paid | New work stops 3 days after it was due. Reading, answering and approving still work | |

**Why both:** the founder wants a monthly plan, with money before work. Step 37 asks for a charge for an accepted result. A plain subscription would charge for a month nobody accepted, and charging only afterwards would have us working first.

**Never charged:** a rejected month, the same month twice, or a disputed month that we find was wrong. That one is credited.

> **An open decision (P13).** The accountant's fee is reported as PKR 7,500 a month, so 9,000 leaves about PKR 230 (`unit-economics.md`). The founder's brief of 2026-12-14 proposes 15,000. **Nothing here or in the product has changed:** the founder decides, and then customers must still say yes.

## Plans

| Plan | Price a month | What is in it | When |
| --- | --- | --- | --- |
| Starter | PKR 5,000 | Up to 50 bank lines, one location, draft reports. **No professional sign-off** | Later |
| **Professional** | **PKR 9,000** | Up to 100 bank lines, a reviewed close, matching with the bank, questions, reports, the AI assistant | **The pilot sells only this** |
| Business | PKR 18,000 | Up to 300 bank lines and three locations, priority support | Later, if we can deliver it |

In the code the Professional plan is called `standard`. The limit of 100 lines **is not enforced.** We talk to the customer instead. Model cost stops at $2 a day for each company.

**Not included:** cleaning up old months, payroll and tax filing. Sales tax, if it applies, goes on top.

**What would change it:** a measured cost above PKR 4,500, or owners who say no at 9,000 (`first-price.md`).

**Refunds and credits,** beyond the rules above: only for a fault we confirmed, and back the same way the money came.

**Real payments:** Stripe doesn't serve businesses in Pakistan, as far as we could see on 2026-12-13. The pilots pay by bank transfer, and Safepay, PayFast, JazzCash or Easypaisa are to be checked (`payments-from-abroad.md`). A new provider needs a new adapter beside `product/src/billing/payments.ts`.
