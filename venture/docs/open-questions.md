# What only you or other people can do

Written by Claude on 2026-12-14, after your decision document. **Every question you could answer alone is answered.** The answers are in `decision-log.md`, with who decided each one. This is what is left, in one list.

| | Who | What | What it holds up | By (your plan) |
| --- | --- | --- | --- | --- |
| **1** | **You** | Read the changes and commit them in GitHub Desktop | Everything: nothing is saved in Git yet | Today |
| **2** | **You** | Buy `ledgerdesk.pk`, and set up its email | Any real person signing up | 20 December |
| **3** | **An accountant** | Three quotes, then approve or change the rules, 20 bank lines and 20 real cases (**part A**) | The product posting anything without asking. Steps 8, 18, 45 | Weeks 2 and 3 |
| **4** | **Ten shop people** | Ten talks, and five tries of the prototype (**part B**) | The Idea gate (15) | 23 December for the talks |
| **5** | **Officials, a bank, a tax adviser, a lawyer** | Facts and the wording of the contract (**part C**) | Taking money, and any real data | Week 6 |
| **6** | **A security specialist** | An independent check (**part C**) | Any real data | Week 6 |
| **7** | **You, with no AI** | Your own words, recordings and the exam (**part D**) | Defences and submission | A little each week |
| **8** | **Other companies** | Accounts that need your identity or money (**part E**) | WhatsApp, emails, files, real payments | Before the first pilot |
| **9** | **Ten pilot customers** | Three months of real use | Gates 27, 42 and 51, and steps 26, 36, 41, 42, 46, 50 | After 1 to 8 |

**Why your document can't fill parts A and B.** Your ten shop profiles, the quotes in them, the three accountants and the prototype results are plans: most have dates that haven't come yet, and their consent says "pending". They are useful for preparing. Recorded as interviews they would fail the step, so nothing in `evidence/` comes from them.

## New: the accounting partner's answers (2026-12-14, evening)

You gave Claude a written summary of an accountant's answers. It is now a package the accountant can approve: [`LedgerDesk-Rules-v1.1/`](LedgerDesk-Rules-v1.1/README.md). **Nothing in it is approved yet,** and nobody here has seen the accountant's own papers. Part A below stays until then, because their written, signed answer is what counts.

| | Who | What | What it holds up |
| --- | --- | --- | --- |
| 1 | **You** | Commit, then run `node scripts/stamp-commit.ts` in `product/` | The accountant can only approve a version that has a commit |
| 2 | **You** | Check the accountant's membership and registration with the professional body itself | Any approval |
| 3 | **You** | Decide the price (P13). The accountant's fee of PKR 7,500 leaves about PKR 230 of 9,000 (`unit-economics.md`) | Any pilot |
| 4 | **The accountant** | Answer P1 to P12 in [`14-pending-decisions.json`](LedgerDesk-Rules-v1.1/14-pending-decisions.json), then fill in and sign a copy of the approval form | The product doing anything without asking |
| 5 | **Three shops** | Written consent ([`pilot/consent.md`](pilot/consent.md)), then October's records | The practice month |
| 6 | **A lawyer** | Who may see a suspicion, what the sign-off says, and the consent text | Any real record |

## Show people these sheets, not this file

**This file is for you only.** It shows your top price and the answers you expect, so anyone who reads it first can no longer give you their own. Each sheet below needs no other document.

| For | Sheet | How |
| --- | --- | --- |
| An accountant | [`ask/accountant.md`](ask/accountant.md) | Give it to them. One copy for each of the three |
| A shop owner or bookkeeper | [`ask/shop-owner.md`](ask/shop-owner.md) | **You ask aloud and write.** One copy for each of the ten |
| A tax adviser, the tax office or a bank | [`ask/tax-and-bank.md`](ask/tax-and-bank.md) | Give it to them, or ask from it |
| A lawyer | [`ask/lawyer.md`](ask/lawyer.md) | Give it to them, with the five drafts if they will check the wording |
| A security specialist | [`ask/security.md`](ask/security.md) | Give it to them |

When a sheet comes back, tell Claude where it is. Claude puts the answers in the right places. Only the prototype try-out (B3), the market facts (C1) and parts D and E are done from this file.

**How to fill it in:** write after **Answer:** or in the empty column, in any language. Leave it blank if you don't know. **No names, phone numbers, emails, shop names or keys.** Then tell Claude: "Part A is done".

---

# Part A. The accountant

Only a qualified accountant can answer. Words in *italics* and the column "Your proposal" are from your document. **They are proposals until the accountant agrees.** Ask for no client names.

### A1 Before you agree

| Ask | Accountant 1 | Accountant 2 | Accountant 3 |
| --- | --- | --- | --- |
| Qualification, and is it current? | | | |
| Small shops they keep books for now | | | |
| Would they sign a month that AI prepared and they checked? | | | |
| Price for checking one month, up to 100 bank lines (PKR) | | | |
| Price for an hour (PKR) | | | |
| Minutes to check **one made-up month**, timed | | | |
| How fast can they answer? | | | |
| Hours a week they can give | | | |
| Will they put the quote in writing? | | | |

**What you are looking for:** an ACCA member or chartered accountant with small shops as clients, about PKR 2,500 a month for each shop, an answer within two days, and about 8 hours a week. **The most you can pay is PKR 3,230 a month for each shop.** Above that, less than half of PKR 9,000 is left.

### A2 The five questions that matter most

1. What do you look at first when you open a month, and what makes you stop?

   **Answer:** 
2. Up to what amount would you sign for entries you haven't looked at one by one? (PKR)

   **Answer:** 
3. What does a beginner always get wrong?

   **Answer:** 
4. Which rules below differ for Pakistan, for Punjab, or by the kind of company?

   **Answer:** 
5. How long does one month take you to check, and what would halve it?

   **Answer:** 

### A3 Twenty draft rules

For each: **is it right? When is it wrong? Where does it come from?** Only the accountant approves. Until then the product asks a person every time.

| # | Draft rule | Ask | Your proposal, 2026-12-14 | The accountant: right, wrong, or change to |
| --- | --- | --- | --- | --- |
| 1 | Every bank line gets one entry | Can one line ever be split? | Change: one line can need several parts. Every entry balances | |
| 2 | **Match a payment before posting it again** | **How many days apart is still the same purchase?** | Keep: 10 days, and the same amount and reference | |
| 3 | If two entries fit one bank line, ask | What else tells them apart? | Keep: compare reference, invoice, date and name. Ask if still unclear | |
| 4 | **A known supplier goes to its usual account** | **Which suppliers, and which account?** When does it fail? | Keep, when the purpose and the amount are as usual | |
| 5 | A general shop needs its receipt | Below what amount isn't the receipt worth chasing? | Change: ask for a receipt every time. Chase first above PKR 1,000 | |
| 6 | The owner's own spending isn't a business cost | How for a company, and how for a sole owner? | Keep: drawings for a sole owner. A director's or shareholder's account in a company | |
| 7 | Business costs on the owner's card still count | How and when is it paid back? | Keep: we owe the owner, or it is money they put in | |
| 8 | A refund lowers the first cost. It isn't income | What if the purchase was last year? | Keep: it reverses the first cost. Last year's needs a look | |
| 9 | A transfer between own accounts is neither income nor cost | What if you see only one side? | Keep: a missing side waits in a clearing account | |
| 10 | Card takings: record the full sales, and the fee | Where do you get the fee? | Keep: sales, fee, refunds and what arrived, each apart | |
| 11 | Cash sales need their own proof | What difference do you accept? | Keep: till records or a cash summary. Write down every difference | |
| 12 | A loan isn't income | Where do you get the split of a repayment? | Keep: capital, interest and charges apart, from the lender's papers | |
| 13 | Something that lasts for years isn't an ordinary cost | Above what amount? Who sets it here? | Change: look at it above PKR 25,000 | |
| 14 | Copy the tax shown on a receipt, and work out none | What must a receipt show to count here? | Change: copy it, then check the invoice before claiming anything | |
| 15 | Pay follows the payroll record | Who may see it? | Keep: few people may see it | |
| 16 | A cost goes in the month it belongs to | Below what amount do you not bother? | Keep: look at it above PKR 5,000 | |
| 17 | Foreign money at the amount the bank took | Which rate does the law want here? | Change: one rate policy, with differences and fees apart | |
| 18 | A signed month stays closed | When do you reopen it? | Keep: reopening needs a yes and a record | |
| 19 | **A large or unusual line needs a person** | **Above what amount?** | Keep: above PKR 25,000, or anything unusual | |
| 20 | Not sure means ask the owner | How many open questions may a signed month have? | Keep: no important question open at sign-off | |

The three in bold (2, 4 and 19) are the ones the product can act on by itself once they are approved.

### A4 What they check before they sign

| Question | Answer |
| --- | --- |
| Besides the large entries, how many of the rest do they look at? *You propose at least 20%, and all above PKR 5,000* | |
| Above what amount must there be a receipt? *You propose PKR 1,000* | |
| Do they check the tax shown on receipts? *You propose yes* | |
| Is this right to sign? *"I have reviewed the bookkeeping records for the specified company and reporting period within the agreed scope. Identified exceptions and limitations are documented in the accompanying report. This review does not constitute a statutory audit or independent assurance opinion."* | |
| By which working day can a month be ready for sign-off? *You propose the 7th* | |
| How many years must each kind of record be kept, and which law says so? *You plan up to ten years* | |

### A5 Twenty bank lines

The column "You" is from your document. **The accountant uses their own sheet, which doesn't show it,** and no AI, because these answers are used to mark the AI.

Use only: **Ingredients, Packaging, Rent, Utilities, Equipment, Bank fees, Delivery, Owner drawings, Sales, Ask a person.** A bakery. DR is money out, CR is money in.

| | Bank line | You | The accountant |
| --- | --- | --- | --- |
| C01 | METRO FLOUR SUPPLY 4250.00 DR | Ingredients | |
| C02 | CITY POWER CO DIRECT DEBIT 612.40 DR | Utilities | |
| C03 | HARBOUR PROPERTY RENT MAR 2800.00 DR | Rent | |
| C04 | CARD TAKINGS SETTLEMENT 1984.15 CR | Ask a person | |
| C05 | BOXWORKS PACKAGING INV 2231 318.00 DR | Packaging | |
| C06 | MONTHLY ACCOUNT FEE 12.00 DR | Bank fees | |
| C07 | GOLDEN DAIRY BUTTER 40KG 356.00 DR | Ingredients | |
| C08 | SWIFT COURIERS WK10 94.50 DR | Delivery | |
| C09 | CITY WATER Q1 188.20 DR | Utilities | |
| C10 | OVEN CARE REPAIR CALLOUT 240.00 DR | Ask a person | |
| C11 | CARD TERMINAL CHARGES FEB 61.37 DR | Bank fees | |
| C12 | SUGAR & SPICE WHOLESALE 720.00 DR | Ingredients | |
| C13 | FIBRELINK INTERNET 45.00 DR | Utilities | |
| C14 | LABEL PRESS STICKERS 77.80 DR | Packaging | |
| C15 | FUEL STOP VAN 58.10 DR | Ask a person | |
| C16 | METRO FLOUR SUPPLY REFUND 250.00 CR | Ingredients | |
| C17 | CORNER GROCER 63.20 DR | Ask a person | |
| C18 | TRANSFER TO J ACCOUNT 500.00 DR | Ask a person | |
| C19 | DECK OVEN MODEL 9 DEPOSIT 6000.00 DR | Ask a person | |
| C20 | LOAN RECEIVED BUSINESS BANK 15000.00 CR | Ask a person | |

### A6 Twenty hard cases from their own work

Real situations, with names and amounts changed. One line each is enough to start. **Your document has 20 made-up ones. They help to test the product, but they don't count here,** because step 8 asks for the expert's own.

| # | What happened | What they did, and why | What a beginner or a program gets wrong |
| --- | --- | --- | --- |
| 1 | | | |
| 2 | | | |
| 3 | | | |

---

# Part B. Shop owners

**Ten people who dealt with their books in the last two months:** five owners first, then three bookkeepers or accountants, then two more. No friends who want to please you. Messages to send are in `discovery/outreach.md`, what to say first in `discovery/consent.md`, and your ten questions in `discovery/interview-guide.md`. **You send them. Claude never contacts anyone.** Keep real names outside this project.

**A good check on yourself:** your document guesses that 8 of 10 have a real problem. Write down what each person really said, above all when it doesn't fit.

### B1 One block for each person

Copy this ten times. Fill it in the same day.

> **Person 1**
> - Date, kind of shop, number of locations: 
> - Owner, bookkeeper or accountant: 
> - Agreed to notes: yes / no
> - How did their last month end go? 
> - Hours it took **them**, and over how many days: 
> - What they paid for it, and to whom (a role, not a name): 
> - What they use now (paper, spreadsheet, WhatsApp, software): 
> - What went late or wrong, and what it cost: 
> - What they have already tried: 
> - Who else decides: 
> - **Their exact words** about the worst part: 
> - **Anything that goes against our idea:** 

### B2 Count after ten

| Question | Number |
| --- | --- |
| Spent under three hours on their last month | |
| Of those, couldn't name a delay, mistake or cost that mattered | |
| Already get finished books on time, and see little reason to change | |
| Pay someone today, and the usual amount (PKR) | |

**You already said what would prove you wrong:** 7 or more of 10 spend under three hours and can't name a delay, mistake or cost that mattered.

### B3 Show the prototype to five of them

Open `venture/prototype/index.html`. Tell them it is made up. Say only: "You've just got this on your phone. Do what you'd do." Then stay quiet.

| Person | What they did | Where they stopped or went wrong | What they looked for that isn't there | What they said about paying |
| --- | --- | --- | --- | --- |
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |

---

# Part C. Facts to look up, and professionals to ask

**Write the source and the date with each answer.** An AI may help you find the page. Read the page yourself.

### C1 The market

| Question | Where | Answer | Source and date |
| --- | --- | --- | --- |
| Shops with one to three locations in Lahore | The statistics office, or a trade body | | |
| What bookkeepers in Lahore ask each month (three prices) | Their own pages, or ask them | | |
| Rules about messaging or calling people you don't know | The telecoms or data authority | | |

### C2 Your bank, the tax office, or a tax adviser

| Question | Answer | Who said so, and the date |
| --- | --- | --- |
| Which kind of company fits, and what does it cost to register? *You plan a single-member private company (SMC), for PKR 15,000 to 25,000* | | |
| What tax goes on our invoice, and who collects it? Ask about **Punjab's tax on services** as well as national tax | | |
| May a person who isn't an accountant sell reviewed bookkeeping? Who must sign? | | |
| Which payment companies serve a business registered in Pakistan? Stripe wasn't on the list on 2026-12-13. *Ask Safepay, PayFast, JazzCash and Easypaisa* | | |
| What does a card payment cost, and how long until the money arrives? *You plan with 3% and 2 to 5 days* | | |
| What papers do we need for money from abroad? | | |

### C3 A lawyer, before the first real customer

Take `pilot-terms.md`, `terms.md`, `privacy-notice.md`, `order-form.md` and `data-permission.md` with you.

| Question | Answer |
| --- | --- |
| May we keep a shop's books on servers in the USA, and send parts to AI companies? What must we tell people? | |
| How long must we keep records, and when must we delete? *You plan up to ten years for final records* | |
| If private data leaks, whom must we tell, and within how many hours or days? *You aim for 24 to 72 hours* | |
| What is the most we could owe a customer if the books are wrong? *You plan: the fees of the last 12 months* | |
| Which law and which courts go in the terms? *You plan: Pakistan, Lahore* | |
| Do we need insurance? Which, and what does it cost? | |
| May we record an interview, and how? | |

### C4 A person who checks security for a living

| Question | Answer |
| --- | --- |
| Can they check our walls between companies, our approvals and how we handle data? | |
| What does it cost, and when can they do it? *You plan PKR 75,000 to 150,000* | |

---

# Part D. You, with no AI

| ☐ | What | Where |
| --- | --- | --- |
| ☐ | **Read the nine design files and change what isn't yours.** They hold your document's words, with a part on how the product differs | `product/spec.md`, and in `product/docs/`: `architecture.md`, `mcp-tools.md`, `screens.md`, `long-work.md`, `platform-policy.md`, `parts.md`, `learning-rules.md`, `internal-workers.md` |
| ☐ | Three lines after each step: what I learned, what was hard, what next. Your document has lines for steps 1 to 6. Put them in if they are your own experience | Each step's `NOTES.md` |
| ☐ | The "Done when" sentence of each step | The same |
| ☐ | The four checks and seven self-tests of step 0 | Step 0 |
| ☐ | **Your founder bio,** one page. Only you know what you have done and what you haven't. Tell Claude in your own words and it grades and improves it, and adds nothing | `founder-bio.md`, step 1 |
| ☐ | The five mistakes of lesson 33.8, checked in our code by hand | Step 18 |
| ☐ | Try the two skills of step 4 in a new session | Step 4 |
| ☐ | Watch one month close on the test site | Step 19 |
| ☐ | Try Ledger Desk once in **Claude Desktop** and save `claude-desktop.png` | Step 34 |
| ☐ | The restore drill and the incident drill | `product/docs/restore-drill.md`, `incident-drill.md` |
| ☐ | Seven recordings: steps 6, 15, 24, 27, 35, 42 and 51 | Your own recorder |
| ☐ | The practice questions, and steps 52 to 54 | Each step |
| ☐ | Push, then look at the first checks on GitHub | Step 28 |
| ☐ | Tag each finished step, and submit | `SUBMITTING.md` |

---

# Part E. Accounts and services

Claude can connect each one when it exists. **You open it, because it needs your identity or your money.** Paste keys only into your own terminal.

| What | What it is for | Until then |
| --- | --- | --- |
| A domain, and email from it | Sign-up, approvals and reminders by email | No real person can sign up |
| A WhatsApp Business account, with Meta's check of your business | Customers writing on WhatsApp | Built and tested, not connected |
| Credit in Cloudflare's AI Gateway, or a paid plan | The worker's own chat on a live address | It answers only on this PC. Claude and ChatGPT work without it |
| A virus scanner for files | Real customers sending receipts | Real companies can't send files. Made-up ones can |
| A payment company that serves Pakistan | Cards and wallets | Bank transfer, turned on by hand |
| Docker, or a paid plan | The filter that hides names in search and learning | Search and learning stay off, so the two pictures of step 32 wait too |
| Developer accounts at QuickBooks or Xero | Customers who keep their books there | Not needed for the pilot |
| A bank feed | Bank lines that arrive by themselves | Files by hand, as you decided |
| **One click in your Stripe sandbox:** Developers → API keys → "Ledger Desk staging" → Edit → Refunds → Write | Trying the refund for someone who leaves early | Built, and tested with a stand-in. Stripe refused our key |
| Your work email, typed once into Promptfoo | The larger attack run you approved (up to USD 10). Promptfoo checks an email before it writes attacks, and Claude may not give it yours. Start with: `npx --prefix evals/runner promptfoo redteam generate -c evals/redteam/promptfooconfig.yaml -o evals/redteam/attacks.yaml`, in `venture/product` | 78 attacks of our own run without it |
| **Your yes to a seventh update of the test site** | One small change of wording in how a close describes itself | The test site has everything else |
| Listing in Claude's and ChatGPT's directories | Being found there | Customers add us by address |
