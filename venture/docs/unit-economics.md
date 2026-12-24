# Unit economics

> **Draft by Claude, not validated.** The costs are the founder's planning figures of 2026-12-14. No customer or measurement stands behind them.
> **There is no pilot month yet, so there is no statement.** Below is the sum the statement will make, on guesses. When real months exist, run `reports/contribution.ts` and `reports/sensitivity.ts`, and replace this page.

## One customer, one month (guesses, in rupees)

| | At PKR 5,000 | At PKR 9,000 | At PKR 12,000 |
| --- | --- | --- | --- |
| Price | 5,000 | 9,000 | 12,000 |
| Models, 300, and servers, 200 | 500 | 500 | 500 |
| **Review** | **2,500** | **2,500** | **2,500** |
| Support | 500 | 500 | 500 |
| Payment fee, 3% | 150 | 270 | 360 |
| **Left** | **1,350 (27%)** | **5,230 (58.1%)** | **8,140 (67.8%)** |

To keep half, charge at least PKR 7,447. Rework isn't counted yet.

**Price floor.** Fixed cost for each customer ÷ (1 − 3% fee − the share to keep). With review at 2,500, the fixed cost is 2,500 + 500 + 500 = 3,500.

| Keep | Review at 2,500 (guess) | Review at 7,500 (the fee reported below): cost 8,500 |
| --- | --- | --- |
| 50% | 3,500 ÷ 0.47 = PKR 7,447 | 8,500 ÷ 0.47 = PKR 18,086 |
| 70% | 3,500 ÷ 0.27 = PKR 12,963 | 8,500 ÷ 0.27 = PKR 31,482 |

**To pay the fixed costs** of PKR 25,000 a month (a planning figure, without pay for the founder), 5 customers are enough: 5 × 5,230 = 26,150.

| Customers | Price × customers | Left, before fixed costs | After fixed costs |
| --- | --- | --- | --- |
| 10 | 90,000 | 52,300 | 27,300 |
| 25 | 225,000 | 130,750 | 105,750 |
| 100 | 900,000 | 523,000 | 498,000 |

This is what the sum gives, not a forecast. Fixed costs won't stay at 25,000 with 100 customers.

**The biggest line is review.** Three things would shrink it: approved rules, so fewer lines need a person; a faster review screen; and a monthly check of samples for shops with clean records. The last one needs the expert's yes.

## With the accountant's fee

On 2026-12-14 the founder reported a fee of **PKR 7,500** for a month of up to 100 lines, and PKR 3,000 for each 100 more. The table above was made with a guess of 2,500. The other lines are the same guesses as before.

| | At PKR 9,000 (live, in test mode) | At PKR 12,000 | At PKR 15,000 (proposed) | At PKR 18,000 |
| --- | --- | --- | --- | --- |
| Review | 7,500 | 7,500 | 7,500 | 7,500 |
| Models, servers, support | 1,000 | 1,000 | 1,000 | 1,000 |
| Payment fee, 3% | 270 | 360 | 450 | 540 |
| **Left** | **230 (2.6%)** | **3,140 (26.2%)** | **6,050 (40.3%)** | **8,960 (49.8%)** |

Insurance, tax and the founder's time aren't in it. To keep half, the price must be at least PKR 18,086, or the fee must be lower. With the live price, one extra hour of help loses money on that customer.

A shop with 140 lines, such as the bakery, costs PKR 10,500 in fees. What it pays for the extra lines isn't decided. The numbers are in `product/reports/pilot-price.json`, and the price is decision P13.

**The accountant thinks shops would pay 12,000 to 18,000.** That is an opinion. A shop that pays is the evidence.

## What we can't know yet

| | How to work it out | Today |
| --- | --- | --- |
| CAC | Money and your own hours spent on a channel ÷ customers won there | No customers |
| How long they stay | 1 ÷ the share who leave each month | No customers |
| LTV | Contribution each month × months they stay | Unknown. **With 4% leaving each month (a guess), it would be PKR 5,230 × 25 = 130,750 at PKR 9,000** |
| Payback | CAC ÷ contribution each month | Unknown |

Write how many customers each number comes from. Under about 20, it is a story and not a rate.

## Against the bills

Each month, compare the report with the bills from Cloudflare, Neon and the model provider. Explain every difference over 5%.

| Month | Report | Bill | Difference | Why |
| --- | --- | --- | --- | --- |
| | | | | |
