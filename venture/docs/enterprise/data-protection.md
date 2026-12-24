# Data protection, for buyers

> Draft by Claude. Nothing is live. A lawyer reads it before a customer does. Figures come from `product/docs/privacy-filter-eval.md`, on 114 texts Claude made up.

**Before text goes into search, learning or a message to us, a filter is to look for personal details and replace them.** It is built but not yet running on our servers. It is designed to run beside our product, and the text doesn't go to the filter's maker.

| | In our test |
| --- | --- |
| Personal details found | **79% (80 of 101)** |
| Marks that were right | 84% (81 of 96) |
| Clean texts marked by mistake | 6 of 27 |
| Best at | Phone numbers and emails (all 15 found) |
| Weakest at | People's names (73%), above all written in small letters (1 of 4) |

**What that means**
- It lowers the risk. It isn't anonymization, and we don't promise it finds everything.
- If the filter is down, that text isn't kept at all.
- **In a conversation, a simpler check runs instead.** It hides emails, phone numbers, cards, account numbers and keys before a model sees them. Names stay, because the work needs them.
- **Receipt photos go to the model as they are.** We can't hide part of a picture.
- Figures for your language and your kind of records may be lower. We can test with made-up examples you write.

**Also**
- Your records are separated from other companies' by the database itself, and tests attack that. We run them on our own computers, not yet automatically on every change.
- We don't train models on your data. What we learn from your corrections stays in your company, after your owner approves it.
- The full list of who handles what: `product/docs/personal-data-flows.md` and `docs/security/subprocessors.md`.
