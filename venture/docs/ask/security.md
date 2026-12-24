# Questions for a security specialist

You can give a price and a plan from this sheet alone. You would see the code, and get a test site, only after we agree.

**Who is asking.** One person in Lahore is starting an online bookkeeping service for small shops, called Ledger Desk for now. AI wrote the code, and another AI has checked it. **No independent person has, so we need one before any real shop's data goes in.** Only made-up companies exist today.

**What there is**

- One web program in TypeScript on Cloudflare Workers, and one Postgres database at Neon. Files go in Cloudflare R2.
- All companies share the same tables. The database keeps them apart with forced row-level security, and each transaction is set to one company.
- People sign in with a password. Owners and reviewers also need a code from a phone app.
- Customers use our web pages, an API with keys, and a connector (MCP, with OAuth) inside Claude and ChatGPT. WhatsApp is built but not connected.
- Signed messages arrive from Stripe, in test mode only. Bank messages are built but not connected.
- AI reads receipts and questions and can suggest an entry. Only a signed-in person can approve what needs approval.

**What we most want to know**

1. Can one company see or change another company's books, through any of these ways in?
2. Can anyone approve something they asked for themselves, or approve without being signed in?
3. Can hidden words in a receipt, a bank line or a document make the AI do something harmful?
4. Can a stolen link, key or phone do more than it should?
5. Can wages or private payments be seen by someone who shouldn't?

| # | Question | Your answer |
| --- | --- | --- |
| 1 | Have you tested systems where many companies share one database? And systems that use AI? | |
| 2 | What would you test, and what would you leave out? | |
| 3 | What do you need from us? | |
| 4 | How many days does it take, and when could you start? | |
| 5 | What does it cost, and does that include checking our fixes? (PKR) | |
| 6 | What do we get: a report with how serious each problem is, and how to repeat it? | |
| 7 | How do you keep our code and what you find private? | |
| 8 | May we show a summary to customers? | |
| 9 | From this sheet alone, what worries you most? | |

| Date | Your experience or certificates (no name needed) |
| --- | --- |
| | |
