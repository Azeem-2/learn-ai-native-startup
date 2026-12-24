# Before your first session with the expert

> **Draft: a qualified professional must confirm every line.** Claude played the expert here, from general knowledge, so that you arrive with good questions. None of this is in `../../ksor/`, and the product uses none of it. Only what your expert says, corrects and approves goes there.

## One made-up case, from start to finish

A clothes shop, March. The bank shows 120 lines.

1. **Check it is complete.** The closing balance for February is the opening balance for March, and no day is missing.
2. **Clear the easy ones.** 90 lines are suppliers seen before, or card takings.
3. **Match what's already there.** 12 purchases came in earlier as receipts, so those lines are linked, not posted again.
4. **Look at the odd ones.** $1,200.00 for a fridge lasts for years. $85.00 at a swim school looks personal. Two lines of $42.50 could each be the same purchase.
5. **Ask the owner once,** with all the questions together, each one short.
6. **Compare the totals** with the statement, and with last month. Rent is missing: was it paid from another account?
7. **Sign,** or say what stops you.

## Twenty rules to put in front of them

For each, ask: is it right? When is it wrong? Can you show me a real case, with the names left out? Where does the rule come from?

| # | Draft rule | Made-up example | Ask |
| --- | --- | --- | --- |
| 1 | **Every bank line gets one entry.** Each line on the bank statement ends up with exactly one entry, or an open question. | An $80.00 card payment has an entry of $80.00 the same day. | Can one line ever be split in two? When? |
| 2 | **Match before you post.** Look for an entry that already records the payment before making a new one. | The owner sent a receipt on the 3rd. The card line arrives on the 5th. They are one purchase. | How many days apart is still the same purchase? |
| 3 | **Two possible matches means ask.** If two entries could fit one bank line, don't choose. Ask. | Two purchases of $42.50 in the same week. | What else tells them apart? |
| 4 | **Known supplier, usual account.** A supplier that always sells the same kind of thing goes to the account used before. | The stationery shop goes to office supplies. | Which suppliers does this never work for? |
| 5 | **A general shop isn't a category.** Supermarkets, online marketplaces and hardware shops sell anything. Look at the receipt. | $64.20 at a supermarket. | Below what amount is the receipt not worth chasing? |
| 6 | **Keep owner's spending out of costs.** Personal spending from the business account is money taken by the owner. | School fees on the shop's card. | How do you treat it for a company, and for a sole owner? |
| 7 | **Business costs on the owner's card still count.** Record the cost, and that the business owes the owner. | Printer paper on the owner's own card. | How and when is it paid back? |
| 8 | **A refund undoes the first entry.** Money back from a supplier reduces that cost. It isn't income. | $42.50 back from the stationery shop. | What if the first purchase was last year? |
| 9 | **A transfer between own accounts is neither income nor cost.** Match both sides. | $1,000.00 from current to savings. | What if you only see one side? |
| 10 | **Card takings arrive after fees.** The bank shows sales less the card company's fee. Record the full sales and the fee. | Sales of $500.00, fee $10.00, bank line $490.00. | Where do you get the fee: each day, or a monthly statement? |
| 11 | **Cash sales need their own proof.** Till reports, not the bank, show cash sales. | The till says $300.00, and $250.00 was paid in. | What difference do you accept? |
| 12 | **A loan isn't income.** Money borrowed is owed. Repayments are part debt, part interest. | $5,000.00 arrives from the bank. | Where do you get the split? |
| 13 | **Something that lasts isn't an ordinary cost.** A fridge or a till that lasts for years is recorded as something owned. | A $1,200.00 fridge. | Above what amount? Who sets it here? |
| 14 | **Record tax shown on a receipt, and work out none.** Copy what the receipt shows. A professional decides what can be claimed. | A receipt with $10.00 tax shown. | What must a receipt show to count here? |
| 15 | **Pay goes by the payroll record.** The bank shows the net pay. The payroll record shows the rest. | $1,500.00 to a member of staff. | Who may see it? |
| 16 | **Put a cost in the month it belongs to.** A yearly bill may belong to twelve months. | $1,200.00 insurance for the year, paid in January. | Below what amount do you not bother? |
| 17 | **Foreign money at the bank's amount.** Use what the bank took, and keep the original amount in the note. | EUR 50.00, and the bank took $54.10. | Which rate does the law want here? |
| 18 | **A signed-off month stays closed.** A late correction goes into the open month with a note, or a qualified person reopens it. | A receipt for March turns up in May. | When do you reopen? |
| 19 | **Large or unusual lines need a person.** Above a limit, or unlike anything before, a person looks, even when the category is clear. | $900.00 to a supplier who usually gets $40.00. | What limit would you sign for? |
| 20 | **Not sure means say so.** Put it under “ask the owner”, never in a “miscellaneous” account. | A transfer with no name. | How many open questions may a month be signed with? |

## The five questions that matter most

1. What do you look at first when you open a month, and what makes you stop?
2. Up to what amount would you sign for entries you haven't looked at one by one?
3. What does a beginner always get wrong?
4. Which of these rules differ by country, or by the kind of company?
5. How long does one month take you to check, and what would halve it?

## After the session

1. Give Claude your rough notes. It writes one draft for each rule in `ksor/knowledge/rules/`, in the expert's words.
2. The expert corrects each one. **Only the expert approves**, or you record it on their written yes and say so in step 8's `NOTES.md`.
3. For the product to act on a rule, three kinds have a form it can read: a supplier's account (4), how many days apart a match may be (2), and the limit for posting with no person (19). The others guide people and the AI's answers.
4. `npm run build:rules` in `product/` shows how many were admitted. Today it is 0, so the product asks a person every time.
