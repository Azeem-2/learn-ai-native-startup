# The 44 accounting rules, draft 1.1.0-draft

> **Draft. The accountant hasn't approved any of this.** It is made from the founder's summary of the accountant's answers (`provenance.md`). Made by `product/scripts/build-rules-package.ts`: change the source, not this file.

The source of each rule is its own file in `ksor/knowledge/rules/`. That is also where the accountant approves it.

- [Rule 1: Bank transaction allocation](#rule-1)
- [Rule 2: Duplicate transaction prevention](#rule-2)
- [Rule 3: Ambiguous transaction matching](#rule-3)
- [Rule 4: Supplier-based classification](#rule-4)
- [Rule 5: General retailer purchases](#rule-5)
- [Rule 6: Personal spending](#rule-6)
- [Rule 7: Business expenses paid personally](#rule-7)
- [Rule 8: Supplier refunds](#rule-8)
- [Rule 9: Internal bank transfers](#rule-9)
- [Rule 10: Card sales and merchant fees](#rule-10)
- [Rule 11: Cash sales reconciliation](#rule-11)
- [Rule 12: Loans and financing](#rule-12)
- [Rule 13: Fixed assets](#rule-13)
- [Rule 14: Sales tax treatment](#rule-14)
- [Rule 15: Payroll](#rule-15)
- [Rule 16: Accruals and prepayments](#rule-16)
- [Rule 17: Foreign currency transactions](#rule-17)
- [Rule 18: Closed-period corrections](#rule-18)
- [Rule 19: Large and unusual transactions](#rule-19)
- [Rule 20: Unresolved transactions](#rule-20)
- [Rule 21: Double-entry accounting](#rule-21)
- [Rule 22: Opening balances](#rule-22)
- [Rule 23: Bank reconciliation](#rule-23)
- [Rule 24: Completeness of records](#rule-24)
- [Rule 25: Inventory accounting](#rule-25)
- [Rule 26: Accounts receivable](#rule-26)
- [Rule 27: Accounts payable](#rule-27)
- [Rule 28: Depreciation](#rule-28)
- [Rule 29: Cash control](#rule-29)
- [Rule 30: Withholding taxes](#rule-30)
- [Rule 31: Supporting evidence](#rule-31)
- [Rule 32: Audit trail](#rule-32)
- [Rule 33: Separation of duties](#rule-33)
- [Rule 34: Data confidentiality](#rule-34)
- [Rule 35: Business data separation](#rule-35)
- [Rule 36: Customer advances](#rule-36)
- [Rule 37: Supplier advances](#rule-37)
- [Rule 38: Accrued liabilities](#rule-38)
- [Rule 39: Duplicate statement imports](#rule-39)
- [Rule 40: Authorized corrections](#rule-40)
- [Rule 41: Petty cash and cash-in-transit](#rule-41)
- [Rule 42: Wastage, spoilage and shrinkage](#rule-42)
- [Rule 43: Cash payment tax-disallowance alerts](#rule-43)
- [Rule 44: Active Taxpayer List and tax status](#rule-44)

---

<a id="rule-1"></a>

## Rule 1: Bank transaction allocation

*Fingerprint: `aaf0a63074e4a1a28798d0ad355607184f2ef2f1a72352a6e4bf70c7f796de0c`*

### Purpose

Every bank line ends up somewhere a person can find it.

### When it applies

- Any line on a business bank, merchant or wallet statement.

### Evidence needed

- The statement line.
- Whatever the category itself needs (rule 31).

### What to do

- Link the line to an entry that exists, or split it over one or more accounts, or keep it as a written-down unresolved item.
- The parts of a split add up to the bank line exactly.
- Never assume that one line is one entry.

### Exceptions

- A line with no answer goes to rule 20, and never to a general expense account.

### What the AI may do

- Prepare a provisional entry only for a verified, repeating name, with the same kind of wording and a usual amount, up to the limit, once this rule is approved.
- Ask about everything else.

### When to ask the customer

- The name is new.
- The words don't say what it was for.

### When the accountant must decide

- The split isn't clear from the papers.

### Where the product enforces it

- The door (`post_entry`)
- The database: an entry must balance
- The close: a line with no entry stops it

### How it is tested

- **Right:** One payment of 12,000 split into 7,000 of stock and 5,000 of rent adds up, and can be posted.
- **Stopped:** A split that adds up to 11,999 is refused, and a new name is never posted alone.

### What the product may do once this is approved

This block does nothing while the rule is a draft.

```json policy
[
  {
    "kind": "applies_in",
    "country": "PK"
  },
  {
    "kind": "post_without_review",
    "currency": "PKR",
    "up_to": "10000.00"
  }
]
```

---

<a id="rule-2"></a>

## Rule 2: Duplicate transaction prevention

*Fingerprint: `a86ff8cc415d1a78fe3a6fce4c693fee28df679ffb1ac9a7ac1e535ab18d3bd6`*

### Purpose

The same money is in the books once.

### When it applies

- Any new entry or imported line.

### Evidence needed

- Account, date, exact amount, bank reference and cheque number, where there are any.

### What to do

- Tell three things apart: the same line brought in twice, a payment that is right to repeat, and a supplier really paid twice.
- A real second payment stays in the books as its own bank movement, and is followed up to get it back.

### Exceptions

- Two equal payments on one day can both be right. A person says so.

### What the AI may do

- Find likely doubles, and say what is the same and what is different.

### When to ask the customer

- Was this paid twice on purpose?

### When the accountant must decide

- A supplier was really paid twice.

### Where the product enforces it

- The door (`post_entry`, same day and near days)
- The import: one bank ID is stored once

### How it is tested

- **Right:** Two bank lines for the same 180,000 both stay, and the second waits for a person with a warning.
- **Stopped:** The same file sent twice adds nothing the second time.

---

<a id="rule-3"></a>

## Rule 3: Ambiguous transaction matching

*Fingerprint: `ba9732d1707f3f11057043a013bdfa0a2e5185cd5240094c903b83171e94c1aa`*

### Purpose

A match rests on more than an equal amount.

### When it applies

- A bank line and an entry show the same money.

### Evidence needed

- Invoice and bank references, name, dates, currency, open balances and papers.

### What to do

- Match when a name or a reference agrees and the days are within the limit for that kind of payment.
- Never choose between several that fit by amount alone.

### Exceptions

None were given.

### What the AI may do

- Suggest a match, and say what agrees.

### When to ask the customer

- The words say only ATM, IBFT, TRANSFER or CASH.
- Several entries fit.

### When the accountant must decide

- Papers disagree about what the payment settles.

### Where the product enforces it

- The door (`match_bank_line`)
- The close: several that fit become a question

### How it is tested

- **Right:** A cheque that clears 30 days later with the same number is matched.
- **Stopped:** Two entries of the same amount become a question, and an equal amount with another name goes to a person.

### What the product may do once this is approved

This block does nothing while the rule is a draft.

```json policy
[
  {
    "kind": "applies_in",
    "country": "PK"
  },
  {
    "kind": "match_window",
    "days": 45,
    "method": "cheque"
  },
  {
    "kind": "match_window",
    "days": 5,
    "method": "card",
    "working": true
  },
  {
    "kind": "match_window",
    "days": 2,
    "method": "transfer",
    "working": true
  }
]
```

---

<a id="rule-4"></a>

## Rule 4: Supplier-based classification

*Fingerprint: `955245bd112f3a6b71e8396866f890fe3004f073165429897998b790ad5ece64`*

### Purpose

A supplier's history helps, and proves nothing.

### When it applies

- The name was seen before.

### Evidence needed

- At least one earlier entry a person accepted.

### What to do

- A verified supplier who sells one kind of thing may get the same account again, within the limit.
- A supplier who sells several kinds needs the receipt.
- What was bought decides, and not who sold it: a printer from a stationery shop is equipment.

### Exceptions

None were given.

### What the AI may do

- Suggest the usual account.

### When to ask the customer

- The supplier sells several kinds of thing and there is no receipt.

### When the accountant must decide

- The purchase doesn't fit what this supplier usually sells.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** The same flour supplier, the same account and a usual amount raise no supplier warning.
- **Stopped:** The same supplier on another account goes to a person.

---

<a id="rule-5"></a>

## Rule 5: General retailer purchases

*Fingerprint: `9b94527be4675472c2b1cddb139039e8437d328f04c535f692ba1f10c8c881af`*

### Purpose

A supermarket bill is split into what it really was.

### When it applies

- A supermarket, an online marketplace or a wholesaler who sells everything.

### Evidence needed

- The bill, with its lines.

### What to do

- Separate goods for resale, things the shop uses, equipment and personal items.
- Split by invoice line above the limit.

### Exceptions

- Small amounts may follow the simpler evidence the accountant approves. Tax papers are always needed where the law asks.

### What the AI may do

- Ask what it was.

### When to ask the customer

- Was this for the shop, or for home?

### When the accountant must decide

- A mixed bill where the split is disputed.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** A bill of 5,000 with its receipt, split into stock and drawings, goes to the accountant with both parts shown.
- **Stopped:** A bill of 2,500 from a general shop on one account with no receipt goes to a person.

---

<a id="rule-6"></a>

## Rule 6: Personal spending

*Fingerprint: `22cfa5cc2c66919c8d71929c174a97bbf770cf02dfe2ba5f10522a26e43a2d87`*

### Purpose

The owner's own spending isn't a cost of the shop.

### When it applies

- A payment that may be for the owner, a partner or a director.

### Evidence needed

- The owner's answer, and papers where there are any.

### What to do

- Sole proprietor: owner drawings (3020).
- Partnership: the account of the partner it was for (3021, 3022 and so on).
- Company: director accounts (1150, 2150), with a legal check. Never drawings.

### Exceptions

None were given.

### What the AI may do

- Flag that a payment looks personal. Never decide it.

### When to ask the customer

- Was this for the shop, or for you?

### When the accountant must decide

- Always: every entry on an owner, partner or director account.

### Where the product enforces it

- The door (`post_entry`)
- The chart: a company has no drawings account

### How it is tested

- **Right:** School fees go to the accountant as drawings.
- **Stopped:** School fees on an expense account, and drawings in a company's books, are never posted alone.

---

<a id="rule-7"></a>

## Rule 7: Business expenses paid personally

*Fingerprint: `e28a6a6be1f3ab05c29d4478247353ca0cd89f6e54e7f8e1eca6fb9d2d289742`*

### Purpose

A real cost counts, whoever paid it.

### When it applies

- The owner paid for the shop from their own pocket.

### Evidence needed

- A receipt or a voucher, and the owner's word for it.

### What to do

- Debit the cost, the asset or the stock. Credit the owner's account.
- Paying the owner back clears that balance. It is never a cost again.

### Exceptions

None were given.

### What the AI may do

- Prepare both entries.

### When to ask the customer

- Did you pay this yourself? Please send the receipt.

### When the accountant must decide

- Always, because the owner's account moves.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** A cost of 3,000 paid by the owner, then paid back, is in the costs once.
- **Stopped:** Paying the owner back on an expense account goes to a person.

---

<a id="rule-8"></a>

## Rule 8: Supplier refunds

*Fingerprint: `be36fd475220c9c1908898188314e3bccf4ecd19c8d7e8211a7c0cfbd36651d2`*

### Purpose

Money a supplier gives back makes the purchase cheaper. It isn't a sale.

### When it applies

- Money comes in from a supplier.

### Evidence needed

- The first purchase, and the credit note.

### What to do

- Match the refund with the first purchase.
- Reduce the cost, the stock, the asset or what we owe.
- Change the sales tax claimed only after the accountant saw a valid credit note.

### Exceptions

- A refund for an earlier month needs a decision about the month and whether it is material.

### What the AI may do

- Suggest which purchase it belongs to.

### When to ask the customer

- Which purchase is this refund for?

### When the accountant must decide

- Every refund with tax on it, and every refund for a closed month.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** A refund of 2,500 that lowers purchases is accepted once a person agrees.
- **Stopped:** A refund posted as a sale goes to a person.

---

<a id="rule-9"></a>

## Rule 9: Internal bank transfers

*Fingerprint: `0fa719bb85b21c8c2c30e9f9b4eb39eafcd1456e79405c1820ce6e5d12466f2c`*

### Purpose

Moving your own money is neither income nor cost.

### When it applies

- Money leaves one account of the business and arrives in another.

### Evidence needed

- Both bank lines.

### What to do

- Match equal and opposite lines within the limit.
- Use 1090 while only one side has arrived. It ends at zero.
- A transfer to a personal account is rule 6.

### Exceptions

None were given.

### What the AI may do

- Suggest the pair.

### When to ask the customer

- Whose account is this?

### When the accountant must decide

- The other account is a person's own.

### Where the product enforces it

- The door (`post_entry`)
- The report: what is left on 1090 is shown

### How it is tested

- **Right:** Bank to wallet through 1090 leaves 1090 at zero and profit unchanged.
- **Stopped:** A transfer posted to income or to a cost goes to a person.

---

<a id="rule-10"></a>

## Rule 10: Card sales and merchant fees

*Fingerprint: `9a05856a32de155e9f52823d8538484fc9c765e86ffabd5517f2be7db86e4c9c`*

### Purpose

A card sale is the full price the customer paid.

### When it applies

- A settlement from a card machine or a wallet.

### Evidence needed

- The merchant's settlement report and the POS sales report.

### What to do

- Record the gross sale. Show fees, refunds, chargebacks and tax on their own lines.
- When the sale is already in the books, the settlement clears 1040. It isn't a second sale.
- Money from the bank is never treated as a new sale by itself.

### Exceptions

None were given.

### What the AI may do

- Work out gross, less the deductions, against what arrived.

### When to ask the customer

- Please send the settlement report.

### When the accountant must decide

- The report and the bank disagree.

### Where the product enforces it

- The door (`post_entry`)
- The close: control 4, worked out from the figures

### How it is tested

- **Right:** 100,000 gross, 2,000 fees and 32,000 refunded is 66,000 received, and all three are shown.
- **Stopped:** The 66,000 on the bank posted as sales goes to a person.

---

<a id="rule-11"></a>

## Rule 11: Cash sales reconciliation

*Fingerprint: `1c1da131dfc41d070fa7cd16d19c1817405f47ba0571f9ceff15a29caf0af116`*

### Purpose

The cash in the till agrees with what was sold and paid.

### When it applies

- Every day with cash sales.

### Evidence needed

- The POS Z-report, the signed cashbook, or the like.

### What to do

- Opening cash + cash received - cash paid - cash put in the bank = closing cash.
- Include what the owner took or put in, and refunds.
- Write down every difference, however small.

### Exceptions

None were given.

### What the AI may do

- Work out the difference.

### When to ask the customer

- What explains this difference?

### When the accountant must decide

- Every write-off, and every difference over the limit.

### Where the product enforces it

- The door (`post_entry`, cash accounts)
- The close: control 5, worked out from the figures

### How it is tested

- **Right:** Cash sales of 50,000 allow a difference of 100, and the till is 80 short: written down and accepted.
- **Stopped:** The till is 150 short: the control fails, and no entry hides it.

---

<a id="rule-12"></a>

## Rule 12: Loans and financing

*Fingerprint: `f602a0a09cb04c12656c679ce0b1b3f46fb3959821c03945c3711d867f27fa86`*

### Purpose

Borrowed money is a debt.

### When it applies

- Money from a bank or a lender, or a payment to one.

### Evidence needed

- The agreement, the lender's statement or the payment plan.

### What to do

- Money received is a liability (2500).
- Split each payment into principal, interest or markup, and fees.
- Islamic financing follows its own contract.

### Exceptions

None were given.

### What the AI may do

- Say that it looks like a loan. Never guess the split.

### When to ask the customer

- Please send the loan papers.

### When the accountant must decide

- Always.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** An instalment of 65,000 split by the payment plan goes to the accountant with its parts.
- **Stopped:** Loan money posted as a sale goes to a person with a warning.

---

<a id="rule-13"></a>

## Rule 13: Fixed assets

*Fingerprint: `8f9c67719d8497b2e62d1d644955bd1f04644e0112ab00792818c4a8c0619fa0`*

### Purpose

Something that lasts for years isn't one month's cost.

### When it applies

- A purchase from the limit up, that lasts over a year.

### Evidence needed

- The invoice, what the thing is, and the day it was ready to use.

### What to do

- Record it in 1500, and in the list of assets.
- Add up purchases that make one asset or one installation.
- Repairs are a cost. A real improvement may be an asset.
- Keep tax depreciation apart.

### Exceptions

- A deposit for equipment is an advance (rule 37).

### What the AI may do

- Flag a large purchase.

### When to ask the customer

- What was bought, and how long will it last?

### When the accountant must decide

- Always.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** A fridge of 85,000 goes to the accountant as an asset.
- **Stopped:** The same fridge posted as repairs goes to a person as a possible asset.

---

<a id="rule-14"></a>

## Rule 14: Sales tax treatment

*Fingerprint: `3613e4bf94269ca1508000d663bd0d1c3e9f00d49e30022c0066da96c8177186`*

### Purpose

Tax is separated, checked, and decided by the accountant.

### When it applies

- A document shows sales tax.

### Evidence needed

- A valid tax invoice, and the registrations of both sides.

### What to do

- Keep federal sales tax and Punjab sales tax on services apart.
- Check the regime, the registration, the invoice, the amount and whether it can be claimed back.
- Tax that can't be claimed back is part of the cost.

### Exceptions

None were given.

### What the AI may do

- Check and warn. Never decide.

### When to ask the customer

- Please send the tax invoice.

### When the accountant must decide

- Always, for the final treatment.

### Where the product enforces it

- The door (`post_entry`, tax accounts)
- The report: warnings only

### How it is tested

- **Right:** Tax that can't be claimed back stays in the cost.
- **Stopped:** Tax put on 1410 to be claimed back goes to the accountant, always.

---

<a id="rule-15"></a>

## Rule 15: Payroll

*Fingerprint: `9c29b2b2ec2a415cc7261ddabe50820af2f382df2b3839cf9edcc8d2b7626c1a`*

### Purpose

Pay follows the approved register, not the bank.

### When it applies

- Pay, an advance to staff, or a deduction.

### Evidence needed

- The approved payroll register.

### What to do

- Separate gross pay, deductions, the employer's share, tax on pay, net pay and advances.
- Check EOBI and Punjab social security where they apply.

### Exceptions

None were given.

### What the AI may do

- Work out gross less deductions, and compare it with what was paid.

### When to ask the customer

- Please send the payroll register.

### When the accountant must decide

- Always.

### Where the product enforces it

- The door (`post_entry`)
- Access: payroll accounts are hidden from viewers, and from reviewers with no written authority
- The close: control 10

### How it is tested

- **Right:** Gross 120,000 less 20,000 is net 100,000, and the register agrees.
- **Stopped:** An advance of 50,000 posted as wages goes to the accountant, and other staff can't see it.

---

<a id="rule-16"></a>

## Rule 16: Accruals and prepayments

*Fingerprint: `5c676eaf6ee816f4e8f42e260952c2d0f71c45113a76e2f902c5f0246c7bdc3b`*

### Purpose

A cost belongs to the months it is for.

### When it applies

- A payment covers other months, or a cost has no bill yet.

### Evidence needed

- The bill, the policy or the contract, with its dates.

### What to do

- Spread a year of insurance or rent over its months, through 1300.
- A small prepayment may be simplified where the accountant allows it, if nothing material goes wrong.

### Exceptions

None were given.

### What the AI may do

- Work out the share for each month.

### When to ask the customer

- Which months does this cover?

### When the accountant must decide

- Every material accrual.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** 120,000 of insurance for a year is 10,000 a month, and the twelve parts add up.
- **Stopped:** A payment that says it is for a year, all in one month's costs, goes to a person.

---

<a id="rule-17"></a>

## Rule 17: Foreign currency transactions

*Fingerprint: `20bddef58f9c68ba2c50f350821140938075fb1e3ea1b0bb9b3bce7ebb4f2a0b`*

### Purpose

The books are in rupees, at the rate of that day.

### When it applies

- Any amount in another currency.

### Evidence needed

- The currency, the rate, where the rate came from and the date.

### What to do

- Show the foreign amount, its value in rupees, the bank's fees and the gain or loss.
- A tax rate of exchange is checked on its own.

### Exceptions

None were given.

### What the AI may do

- Work out the rupee value from a rate someone gave.

### When to ask the customer

- Which rate did the bank use?

### When the accountant must decide

- Always.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** USD 400 at 280.50 is 112,200.00, with the bank's fee on its own line.
- **Stopped:** An entry in USD in a rupee company goes to a person.

---

<a id="rule-18"></a>

## Rule 18: Closed-period corrections

*Fingerprint: `6bf04fdf573a46a521424bb26c350a498aad55e34292dab7571cbb93f117ccb9`*

### Purpose

A signed month doesn't change behind anyone's back.

### When it applies

- Anything that would change a closed month.

### Evidence needed

- The reason, and the papers behind it.

### What to do

- The month is locked in the database.
- A small mistake is corrected in an open month, in the open.
- A material one is restated under the framework that applies.
- Opening a month again keeps the first report, the first entries, the reason, who agreed, the correction, the new report and the new approval.

### Exceptions

- Not every old mistake is a cost of this month.

### What the AI may do

- Prepare a correction. Never open a month.

### When to ask the customer

This rule has no question for the customer.

### When the accountant must decide

- Always.

### Where the product enforces it

- The database: no entry in a closed month
- The door (`reopen_period`)
- The report keeps every version

### How it is tested

- **Right:** The partner agrees to open March, with a reason. The first report is still there afterwards.
- **Stopped:** An entry dated in a closed month is refused by the product, and by the database if the product is bypassed.

---

<a id="rule-19"></a>

## Rule 19: Large and unusual transactions

*Fingerprint: `dbdcb64427340edcb3451901e940964b5ae1b67a8e5dc389605655cd3ec02b73`*

### Purpose

Large and strange payments get a better look.

### When it applies

- Every entry.

### Evidence needed

- Whatever its category needs.

### What to do

- Above the first limit, a person looks at it.
- From the second limit, the partner does.
- A payment well over the supplier's average is flagged.
- Something strange needs a person at any amount.

### Exceptions

None were given.

### What the AI may do

- Work out the averages, and flag.

### When to ask the customer

- Why was this payment larger than usual?

### When the accountant must decide

- From the second limit, and whenever something looks wrong.

### Where the product enforces it

- The door (`post_entry`)
- Approval: an alternate is refused

### How it is tested

- **Right:** An entry of 10,000.00 isn't over the first limit.
- **Stopped:** An entry of 10,000.01 needs a person, 25,000.00 needs the partner, and three payments of 9,000 to one name in a month are added up.

---

<a id="rule-20"></a>

## Rule 20: Unresolved transactions

*Fingerprint: `47aec758f4ad48ca31a63553e62394b9b0cad918412c42737f0ce756b33fbc8e`*

### Purpose

What we don't know is shown as unknown.

### When it applies

- Nobody can say yet what a payment was.

### Evidence needed

- What was asked, and what was answered.

### What to do

- Use 2910 for money out and 2920 for money in.
- Never use a general expense, drawings or sales for it.
- Moving it later needs evidence and the accountant.

### Exceptions

- Minor, written-down exceptions may stay within the limits.

### What the AI may do

- Ask. Never clear it to make a report look clean.

### When to ask the customer

- What was this payment for?

### When the accountant must decide

- After the days allowed, and for every move out of these accounts.

### Where the product enforces it

- The door (`post_entry`, `close_period`)
- The close: controls 14 to 16

### How it is tested

- **Right:** Three minor exceptions of 800 may stay, when the shop's costs are high enough.
- **Stopped:** A balance on 2910 stops the close, and so does a fourth minor exception.

---

<a id="rule-21"></a>

## Rule 21: Double-entry accounting

*Fingerprint: `acf5aa8379f29b9250e66716d70cce264d19da8a3bb3cdb3129355ab678b3c0d`*

### Purpose

Every entry balances, exactly.

### When it applies

- Every entry.

### Evidence needed

None of its own.

### What to do

- Debits equal credits, in each currency.
- Amounts are exact decimals. There are no floats.

### Exceptions

None were given.

### What the AI may do

- Prepare balanced entries.

### When to ask the customer

This rule has no question for the customer.

### When the accountant must decide

This rule works by itself, in code.

### Where the product enforces it

- The door (`post_entry`)
- The database: a trigger on every entry

### How it is tested

- **Right:** 100.10 split into 33.37, 33.37 and 33.36 balances.
- **Stopped:** An entry that is 0.01 out is refused, also by the database.

---

<a id="rule-22"></a>

## Rule 22: Opening balances

*Fingerprint: `8a45ec26e62998bb8c5f2bb442d2cb85b13e3875b71522c0e648dff2ecfd2340`*

### Purpose

A month starts where the last one ended.

### When it applies

- A new customer, or a new month.

### Evidence needed

- The approved closing balances of the month before, or reliable opening records.

### What to do

- Compare the opening balances with the last approved ones.
- A tax wealth statement isn't a trial balance.

### Exceptions

None were given.

### What the AI may do

- Compare, and show the difference.

### When to ask the customer

- Please send last year's closing balances.

### When the accountant must decide

- Every opening entry.

### Where the product enforces it

- The close: control 1
- The door (`post_entry`, owner accounts)

### How it is tested

- **Right:** The month before was closed here, so its balances carry over.
- **Stopped:** With no closed month before, the close waits until the accountant confirms the opening balances.

---

<a id="rule-23"></a>

## Rule 23: Bank reconciliation

*Fingerprint: `4dc677eaab097a993f8d09e1be5684f263a28f01873f46c0c71b006d020ce5a7`*

### Purpose

The books and the bank agree to the paisa.

### When it applies

- Every business bank, merchant and wallet account.

### Evidence needed

- A complete statement with its closing balance.

### What to do

- What can't be explained is 0.00.
- Write down real timing differences, such as a cheque nobody has cashed yet.
- Never post an entry only to make it fit.

### Exceptions

None were given.

### What the AI may do

- Prepare the reconciliation.

### When to ask the customer

- Please send the statement for this account.

### When the accountant must decide

- Any difference that stays.

### Where the product enforces it

- The close: control 3

### How it is tested

- **Right:** Books 95,000, the bank 100,000 and an uncashed cheque of 5,000: explained.
- **Stopped:** The same with a cheque of 4,999.99 stops the close.

---

<a id="rule-24"></a>

## Rule 24: Completeness of records

*Fingerprint: `ddf689756c96b6ba7b648114a0c964ebaa6bde0813f23840d785f3560fa78dec`*

### Purpose

Nothing is missing from the month.

### When it applies

- Every month.

### Evidence needed

- Statements, sales reports, settlements, invoices in order, and cash records.

### What to do

- Look for missing pages, days, accounts, sales reports, invoice numbers, cash movements and settlements.
- A reconciled bank doesn't prove that everything was recorded.

### Exceptions

None were given.

### What the AI may do

- Find gaps, and ask for them.

### When to ask the customer

- The statement for 16 and 17 March is missing. Please send it.

### When the accountant must decide

- Records stay missing.

### Where the product enforces it

- The import: the running balance must add up
- The close: control 2

### How it is tested

- **Right:** Two statements, 1 to 15 and 16 to 31, cover the month.
- **Stopped:** 1 to 15 and 18 to 31 leave a gap, and the close says which days.

---

<a id="rule-25"></a>

## Rule 25: Inventory accounting

*Fingerprint: `dda83329014bce5e37c5834a26b655d7d123d787e0e95b38e56a1c13544f09a6`*

### Purpose

The cost of what was sold comes from a stock count.

### When it applies

- The shop sells goods.

### Evidence needed

- A stock count with values, or good POS stock records.

### What to do

- Periodic: opening stock + net purchases + direct costs - closing stock = cost of goods sold.
- FIFO or weighted average, as approved.
- Look at a margin that moved more than the limit.

### Exceptions

None were given.

### What the AI may do

- Work out the sum and the margin.

### When to ask the customer

- Please send the stock count for the last day of the month.

### When the accountant must decide

- The method, the value of stock, and an odd margin.

### Where the product enforces it

- The close: control 11, worked out from the figures

### How it is tested

- **Right:** 200,000 + 500,000 + 20,000 - 220,000 = 500,000.
- **Stopped:** With no closing count there is no figure, and no guess.

---

<a id="rule-26"></a>

## Rule 26: Accounts receivable

*Fingerprint: `aad238106eb069703783080863a6fd5a4058f04a603ba0b616c8d3fa5d2caee6`*

### Purpose

We know who owes the shop, and for how long.

### When it applies

- A sale on credit, or a payment for one.

### Evidence needed

- The invoice, and who paid.

### What to do

- Keep a record for each customer: sales, payments, credits and what is open.
- Group by age: 0 to 30, 31 to 60, 61 to 90, and over 90 days.

### Exceptions

None were given.

### What the AI may do

- Work out the ages. Suggest which invoice a payment settles.

### When to ask the customer

- Which invoice is this payment for?

### When the accountant must decide

- A write-off.

### Where the product enforces it

- The report: ages by customer
- The door (`post_entry`, write-off account)

### How it is tested

- **Right:** A payment of 6,000 on an invoice of 10,000 leaves 4,000 in its age group.
- **Stopped:** A write-off goes to the accountant, and two customers with similar names aren't mixed.

---

<a id="rule-27"></a>

## Rule 27: Accounts payable

*Fingerprint: `9c2b52ee3bb4a11fd6f167cba5d11f5ab90f1a860c9fd499e04cf2eca26ad232`*

### Purpose

A bill is a cost once, when it comes, and not again when it is paid.

### When it applies

- A purchase on credit, or its payment.

### Evidence needed

- The invoice.

### What to do

- Keep a record for each supplier: invoices, payments, advances, part payments, credit notes and tax withheld.
- Paying a bill lowers 2010.

### Exceptions

None were given.

### What the AI may do

- Work out what is open.

### When to ask the customer

- Which bill did this pay?

### When the accountant must decide

- A balance the supplier disputes.

### Where the product enforces it

- The report: ages by supplier
- The door (`post_entry`, an open bill for the same supplier)

### How it is tested

- **Right:** A bill of 40,000 paid next month is in the costs once.
- **Stopped:** A payment posted as a new cost while the same bill is open goes to a person.

---

<a id="rule-28"></a>

## Rule 28: Depreciation

*Fingerprint: `61269f6aef0d3ea3303fe7b48383e2a2112abd9dd1ffd233f843fcdced2f8684`*

### Purpose

An asset's cost is spread over its life.

### When it applies

- An asset in use.

### Evidence needed

- The list of assets: dates, cost, life, value at the end and method.

### What to do

- Straight line or reducing balance, as approved.
- Keep tax depreciation in its own schedule.
- No tax rate is used before it is verified.

### Exceptions

None were given.

### What the AI may do

- Work out the month's share.

### When to ask the customer

This rule has no question for the customer.

### When the accountant must decide

- The method, the life and the value at the end.

### Where the product enforces it

- The door (`post_entry`, asset accounts)

### How it is tested

- **Right:** 120,000 over 5 years is 2,000 a month, and the last month makes it exact.
- **Stopped:** No tax rate is in the product, so no tax depreciation is worked out.

---

<a id="rule-29"></a>

## Rule 29: Cash control

*Fingerprint: `429caf264f35de6df0b23d499a88db8e0de1763c5cf6d8fba57c45c032ef864a`*

### Purpose

Cash on paper is cash in the box.

### When it applies

- Cash comes in or goes out.

### Evidence needed

- A count, and the cashbook.

### What to do

- Compare the count with the books.
- Cash can't be below zero.
- A cost stays a cost in the books even when tax may not allow it because it was paid in cash.

### Exceptions

None were given.

### What the AI may do

- Flag cash below zero, and large cash payments.

### When to ask the customer

- How was this paid, when the till didn't have enough?

### When the accountant must decide

- Every difference with no explanation.

### Where the product enforces it

- The door (`post_entry`)
- The close: control 5

### How it is tested

- **Right:** A cash payment the till can cover raises no cash warning.
- **Stopped:** One that would take the till below zero goes to a person, and cash below zero stops the close.

---

<a id="rule-30"></a>

## Rule 30: Withholding taxes

*Fingerprint: `fbf58ef3460b19fd374f5737df53aa9faa044b7d11218da3efbc8e2a9fec338c`*

### Purpose

Tax held back is owed to the state, and decided by the accountant.

### When it applies

- Pay, goods, services, contracts or rent.

### Evidence needed

- Who must withhold, the other side's status, the period, the rate, exemptions and certificates.

### What to do

- Keep tax we owe (2400) apart from tax held back from us (1400).

### Exceptions

None were given.

### What the AI may do

- Say that withholding may apply.

### When to ask the customer

- Do you have the tax certificate?

### When the accountant must decide

- Always.

### Where the product enforces it

- The door (`post_entry`, tax accounts)

### How it is tested

- **Right:** Tax a customer held back goes to 1400, through the accountant.
- **Stopped:** An entry on 2400 is never posted alone.

---

<a id="rule-31"></a>

## Rule 31: Supporting evidence

*Fingerprint: `97cf22117b2adf386577d9cde4f7308377f508dbd97580abcb07832a58ef5062`*

### Purpose

Every entry can be traced to a paper.

### When it applies

- Every entry.

### Evidence needed

- A receipt or equal evidence above the limit.
- Always, for tax, assets, loans, the owner's money and anything risky.
- For bank fees, the statement is enough.

### What to do

- Link the paper to the entry.
- Write down what is missing, and follow it up.

### Exceptions

- Small, low-risk amounts below the second limit aren't chased.

### What the AI may do

- Match papers to entries, and list what is missing.

### When to ask the customer

- Please send the invoice for this payment.

### When the accountant must decide

- A risky entry with no paper.

### Where the product enforces it

- The door (`post_entry`)
- The close: control 7

### How it is tested

- **Right:** A bank fee of 1,500 on the statement needs no receipt.
- **Stopped:** A payment of 1,000.01 with no receipt goes to a person, and is on the close's list.

---

<a id="rule-32"></a>

## Rule 32: Audit trail

*Fingerprint: `c00360521af620dfdcbb5daf911f36c7274300b181308242107c3547624b7db0`*

### Purpose

Anyone can see who did what, when and why.

### When it applies

- Every change.

### Evidence needed

None of its own.

### What to do

- Write down who or which AI, when, the old and the new value, why, the evidence, the rule's version and the approval.
- Nothing in this record is changed or removed.

### Exceptions

- Erasing a customer's data on their request keeps the proof that it was erased.

### What the AI may do

- Everything the AI does is written down by code, and not by the AI.

### When to ask the customer

This rule has no question for the customer.

### When the accountant must decide

This rule works by itself, in code.

### Where the product enforces it

- The door: `door_records`
- The database: no right to change or delete

### How it is tested

- **Right:** One posting leaves a decision, an approval by name, an intent and an outcome.
- **Stopped:** The product's own database login can't change or delete a record of it.

---

<a id="rule-33"></a>

## Rule 33: Separation of duties

*Fingerprint: `b9f8bede35ccd25ee2c800d585cbb4906cf954546c01315c794084f7c38a02d5`*

### Purpose

The one who prepares isn't the one who approves.

### When it applies

- Every entry and every month.

### Evidence needed

None of its own.

### What to do

- The AI prepares. The customer explains. The accountant approves.
- Everything the AI makes is provisional until the month is signed, bank fees too.

### Exceptions

None were given.

### What the AI may do

- Prepare. Never approve.

### When to ask the customer

This rule has no question for the customer.

### When the accountant must decide

- The month, always.

### Where the product enforces it

- Approval: only a person with a current, written authority
- The database: a month can't be locked without such an approval

### How it is tested

- **Right:** The partner signs a month that the AI prepared.
- **Stopped:** The AI, the owner, a reviewer with no written authority and the person who asked are all refused.

---

<a id="rule-34"></a>

## Rule 34: Data confidentiality

*Fingerprint: `8a0f33faec13c95cf9f68409e2d9e1fd24d510e3ac161fff089c496210c03c28`*

### Purpose

The customer's books stay private.

### When it applies

- All customer data.

### Evidence needed

None of its own.

### What to do

- Encrypted on the way and where it is kept.
- Never used to train a model without the customer's yes.
- A suspicion of fraud is shown only to the accountant.

### Exceptions

None were given.

### What the AI may do

- Read only what the person it works for may read.

### When to ask the customer

This rule has no question for the customer.

### When the accountant must decide

This rule works by itself, in code.

### Where the product enforces it

- Access: confidential exceptions
- The logs: IDs, never contents

### How it is tested

- **Right:** The accountant sees a confidential warning.
- **Stopped:** The owner, a viewer and the AI don't see it, and don't see that it exists.

---

<a id="rule-35"></a>

## Rule 35: Business data separation

*Fingerprint: `5be7c484d86150f4fd93e989e7b8610804d011aa0ce2be0d2ffc4c2953002024`*

### Purpose

One business never sees another's books.

### When it applies

- Every read and every change.

### Evidence needed

None of its own.

### What to do

- The company comes from the sign-in, and never from what someone types.
- Two businesses of one owner are two sets of books, even with one bank account between them.

### Exceptions

None were given.

### What the AI may do

- Work for one company at a time.

### When to ask the customer

- Which of your businesses was this for?

### When the accountant must decide

- A bank account shared by two businesses.

### Where the product enforces it

- The database: a wall on every table
- The cross-tenant tests

### How it is tested

- **Right:** Each business reads its own closing checks.
- **Stopped:** Every attack from the other company finds nothing.

---

<a id="rule-36"></a>

## Rule 36: Customer advances

*Fingerprint: `0fb5bdafa445bf7368c786ced199cf9b87760c5ebc1f638d1694cefc3cd90eb6`*

### Purpose

Money for something not delivered yet isn't a sale.

### When it applies

- A customer pays before they get the goods.

### Evidence needed

- The order, and the delivery date.

### What to do

- Record it in 2100.
- It becomes a sale when the goods are handed over.

### Exceptions

None were given.

### What the AI may do

- Flag words such as advance, deposit and booking.

### When to ask the customer

- When will this order be delivered?

### When the accountant must decide

- A large advance, or one nobody collects.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** 150,000 for a wedding cake next month is in 2100, and a sale on the day of delivery.
- **Stopped:** The same money posted as a sale goes to a person.

---

<a id="rule-37"></a>

## Rule 37: Supplier advances

*Fingerprint: `132e27c7b08d0a43825e21ac3a384f335d3d73676e50b3bf0e183b1b82ccc2c6`*

### Purpose

Paying early buys a claim, not a cost.

### When it applies

- A supplier is paid before delivery.

### Evidence needed

- The order or the agreement.

### What to do

- Record it in 1110, or in 1120 for equipment.
- Clear it against the delivery, the invoice or a refund.

### Exceptions

None were given.

### What the AI may do

- Flag words such as advance and deposit.

### When to ask the customer

- Has this been delivered yet?

### When the accountant must decide

- Every equipment advance.

### Where the product enforces it

- The door (`post_entry`)

### How it is tested

- **Right:** An advance of 8,000 in 1110 is cleared when the bill comes.
- **Stopped:** An advance on an expense account goes to a person.

---

<a id="rule-38"></a>

## Rule 38: Accrued liabilities

*Fingerprint: `98781c45957ea38a077a268515e35679661472d06d0ddd3b2979c132dc7811f5`*

### Purpose

A cost counts in its month, even before the bill.

### When it applies

- The month ends and a cost has no bill.

### Evidence needed

- How it was estimated, and later the real bill.

### What to do

- Record it in 2200.
- Turn it round, or settle it, when the bill comes.

### Exceptions

None were given.

### What the AI may do

- Suggest usual bills that are missing this month.

### When to ask the customer

- Has the electricity bill for March come?

### When the accountant must decide

- Always, at the month's end.

### Where the product enforces it

- The door (`post_entry`, 2200)

### How it is tested

- **Right:** An estimate of 18,000 for electricity goes to the accountant with how it was worked out.
- **Stopped:** An accrual is never posted alone.

---

<a id="rule-39"></a>

## Rule 39: Duplicate statement imports

*Fingerprint: `d0e7c4ce83a7fc530b7563acd6dd06b053726e8c9f991de68b331f88836d6641`*

### Purpose

A statement can be sent twice without harm.

### When it applies

- A statement file arrives.

### Evidence needed

- The file, the account, the bank's own IDs and what was imported before.

### What to do

- The same file again adds nothing, and we say when it came before.
- A statement that overlaps adds only its new lines.
- Every real movement is kept.
- A line that may be a double, with no bank ID to tell, is added and flagged.

### Exceptions

None were given.

### What the AI may do

- Compare, and say what is new.

### When to ask the customer

- Is this the same payment, or another one?

### When the accountant must decide

- A possible double that nobody can settle.

### Where the product enforces it

- The import: file hash and history
- The database: one line for each bank ID

### How it is tested

- **Right:** 1 to 15 March, then 10 to 31 March: only the new lines are added.
- **Stopped:** The same file twice, at the same moment, adds each line once.

---

<a id="rule-40"></a>

## Rule 40: Authorized corrections

*Fingerprint: `ddc7bdc2a41c5f1e2e29c5aff087f11f57019946d282a24d1b5a78d4c034246a`*

### Purpose

A correction is added. The first entry stays.

### When it applies

- Something in the books is wrong.

### Evidence needed

- Why it is wrong, and the papers.

### What to do

- Post an entry that takes the first one back, and then the right one.
- Both name the reason.

### Exceptions

None were given.

### What the AI may do

- Prepare the correction. Never approve it.

### When to ask the customer

This rule has no question for the customer.

### When the accountant must decide

- Always.

### Where the product enforces it

- The door (`post_entry`)
- The database: no right to change an entry

### How it is tested

- **Right:** A correction shows the reviewer which entry it takes back.
- **Stopped:** The AI's own correction waits for a person, and the first entry can't be changed.

---

<a id="rule-41"></a>

## Rule 41: Petty cash and cash-in-transit

*Fingerprint: `3188a909c49af211e5d391d07e099d43abe48b53c65e3f5844278df2bf5a52cd`*

### Purpose

Each box of cash is counted on its own.

### When it applies

- Cash in the till, in petty cash or on its way to the bank.

### Evidence needed

- A count, and vouchers.

### What to do

- Keep 1010, 1020 and 1025 apart, and check each.
- Moving cash between them is neither income nor cost.

### Exceptions

None were given.

### What the AI may do

- Prepare drafts and warnings.

### When to ask the customer

- Was this cash put in the bank, and when?

### When the accountant must decide

- Every write-off and every correction of cash.

### Where the product enforces it

- The door (`post_entry`, cash accounts)
- The close: control 5

### How it is tested

- **Right:** The bank gives 20,000 for petty cash: 1020 goes up and 1030 goes down.
- **Stopped:** Cash that leaves with no paper goes to a person at any amount.

---

<a id="rule-42"></a>

## Rule 42: Wastage, spoilage and shrinkage

*Fingerprint: `3688ecbaa629bf24a1be9bb1610362d5a1732bcc66f9df19360291f1b9f1276b`*

### Purpose

Lost goods are counted, named and approved.

### When it applies

- Stock is spoiled, damaged, expired, missing or perhaps stolen.

### Evidence needed

- A stock count or a waste report.

### What to do

- Keep normal spoilage, abnormal loss, damage, expiry and suspected theft apart.
- Use 5090, 5091 and 5092.

### Exceptions

None were given.

### What the AI may do

- Prepare a proposal.

### When to ask the customer

- What happened to these goods?

### When the accountant must decide

- Always.

### Where the product enforces it

- The door (`post_entry`, stock-loss accounts)
- The close: control 11

### How it is tested

- **Right:** Damaged flour of 220,000 goes to the partner with the count.
- **Stopped:** A write-off of 1 rupee still needs the accountant.

---

<a id="rule-43"></a>

## Rule 43: Cash payment tax-disallowance alerts

*Fingerprint: `7f10336dd8cc751c6ee6774c433e67ee3532d75a3a797c05c8f6a9591ef7541d`*

### Purpose

Warn early about cash payments that tax may not allow.

### When it applies

- A cost is paid in cash.

### Evidence needed

- How it was paid.

### What to do

- Warn when one cash payment, or the total under one account, is over the reported amounts.
- Never change the books because of it.
- The accountant reported exceptions: up to 25,000, utility bills, freight, travel, postage, and taxes, duties, fees and fines.

### Exceptions

- The exceptions above. The exact words, the time over which to add up and the rules for companies aren't verified.

### What the AI may do

- Warn. Never work out a disallowance.

### When to ask the customer

- Can you pay this supplier through the bank from now on?

### When the accountant must decide

- The decision, always.

### Where the product enforces it

- The report: a warning, with no amount of tax

### How it is tested

- **Right:** Cash payments of 55,000 a week to a supplier give a warning in the tax part of the report.
- **Stopped:** The cost stays in the books in full, and utilities give no warning.

---

<a id="rule-44"></a>

## Rule 44: Active Taxpayer List and tax status

*Fingerprint: `5a75e87b6d98e414e0ae59e4f0166688e19824f3fe18d50bff18abdbf9767330`*

### Purpose

Tax status is looked up, dated and never assumed.

### When it applies

- A supplier or customer whose tax status matters.

### Evidence needed

- The status, the number, the day, the source, the period and the result.

### What to do

- Being on the income tax list, being registered for sales tax and being active for sales tax are three different things.
- A tax number printed on a bill proves nothing.

### Exceptions

None were given.

### What the AI may do

- Look it up through an authorized source, when there is one, and warn.

### When to ask the customer

- Please send your supplier's registration certificate.

### When the accountant must decide

- Every decision on withholding or on claiming tax back.

### Where the product enforces it

- The close: control 12 says that nobody recorded a check
- There is no automatic lookup yet

### How it is tested

- **Right:** A check that a person made is written down with its source and date.
- **Stopped:** With no check, the status is "not checked". It is never "active".
