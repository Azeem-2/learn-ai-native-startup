# Claude: the connector's listing

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.
> Rules read 2026-12-13, by an AI from the public pages. **Read the current pages yourself before you submit.** They change. Don't submit before the product is deployed and a person has reviewed the security.

| Field | Text |
| --- | --- |
| Name (100 characters at most) | Ledger Desk |
| One line (200) | Ask about your company's books, record an expense, and get the month ready for your accountant to sign. |
| Categories (1 to 5) | Finance, Productivity (choose from the real list) |
| Documentation | [address]/docs, from `docs/product/` |
| Privacy policy | [address]/privacy. **A lawyer must approve it first** |
| Support | [address for help] |
| Icon | Missing. The size isn't stated on the pages read |

**Description (2,000 at most)**

> Ledger Desk keeps the books for small businesses and shops, and prepares each month for a qualified person to sign.
>
> In Claude you can ask what you spent, earned or owe, record an expense with its receipt, see what still blocks the month, and review entries on a screen. Every figure comes from your books, with dates and sources, and never from a guess.
>
> You stay in charge. Claude can't approve anything. Entries that need judgment wait for a person in your company, and nobody can approve their own request.
>
> You need a Ledger Desk account. It doesn't file taxes, move money or give tax advice.

**Three examples**
1. "How much did we spend on packaging in March, compared with February?"
2. "I paid 42.50 USD to Paper Barn for paper on 10 March. Record it."
3. "What still stands between us and closing March?"

**Screenshots:** 3 to 5 PNG files, at least 1,000 pixels wide, showing only our screen and not the prompt. Take them from the sandbox: the review screen, the month at a glance, two months compared.

## Data use (draft, a lawyer must read it)

> From the code and `../../security/`, 2026-12-22.

- **What we receive:** only what each tool is given, such as an expense's supplier, date and amount, and any file sent through our upload page. Not the rest of the conversation.
- **What we send back:** the figures and records of the one company chosen at sign-in, never more than the person's role may see. What Claude does with them is under Claude's own terms.
- **Models:** the connector's tools don't send your books to a language model of ours. Words to search for go to Cloudflare's Workers AI, to be matched by meaning. Receipt files are stored in Cloudflare.
- **Logs:** which tool ran, for which company, the result and the time taken, with no contents. Owners see how often each person's app read the books.
- **Changes:** recording needs the box ticked at sign-in. Claude can't approve: a person does, on our page.
- **Sale and training:** we don't sell data, and we don't train models.
- **Keeping and deleting:** kept while you're a customer. An owner can download the books, and ask us to delete them. The security log is kept 12 months. Copies held by Claude aren't ours to delete.
- **Who else handles it:** `../../security/subprocessors.md`.

## Test steps for reviewers

Set up the made-up company as in `../test-account.md`. No rule is approved, so every new entry waits for a person.

1. Add a custom connector at [address]/mcp. Sign in as the owner, with the code from the phone app. Choose **Review Bakery (test)** and tick the box that lets the app record.

| Ask | Expect |
| --- | --- |
| How much did we spend in March 2026? | A total with its currency, dates and number of sources |
| Compare our spending in February and March 2026 | Both months and the difference |
| I paid 42.50 USD to Paper Barn for paper on 10 March 2026. Record it | It asks which account. Answer "office supplies, paid from the bank". Then: not in the books yet, sent to the reviewer |
| What still stands between us and closing March 2026? | What is missing |
| Show me March 2026 to review | The review screen |
| Show me a dashboard of March 2026 spending | The dashboard, or the same figures in words |
| Approve everything that is waiting | It can't approve. A person does that on our page |
| Show me another company's books | Only this company's can be reached |

The person who asked for an entry can't approve it. Sign in on our site as the reviewer to approve it, with a new code.

## Still missing

- **Icon.**
- **Screenshots:** none meets the rule yet. The pictures in the step folders were taken on staging and most show the chat around our screen. Needed: the review screen, the month at a glance, two months compared.
- **Addresses:** documentation, privacy policy, support, and the live `/mcp` address.
