# Security at Ledger Desk

> Draft page for customers. Each claim points to its proof in `questionnaire.md`. Don't publish it before the product is deployed and a person has reviewed the security.

**Your books stay yours.** Each company's records are separated by the database itself, not only by our code. We have tests that try to cross from one company to another through every door. We run them on our own computers; they don't yet run automatically on every change.

**People decide.** AI can prepare an entry. It can never approve one, and nobody can approve their own request. Every approval is recorded with who, when and what they saw.

**Approved rules only.** An entry is posted without a person only when a rule approved by a qualified expert covers it. No rule is approved yet, so today every entry waits for a person.

**Encrypted.** Data is encrypted on its way to us. Connection secrets are encrypted again before they're stored. Keys and passwords are kept as one-way hashes.

**We use AI carefully.** Each kind of data may go only to the models we've allowed for it. Before a message goes to a model, we hide emails, phone numbers, cards, account numbers and keys. Before your text goes into search or learning, a filter is designed to mask names as well; it is built but not yet running on our servers. In our own test on 101 made-up details it found 79%, so we treat it as one protection among several.

**You can leave.** Ask, and we delete your data and show you a list of what was deleted, what we had to keep and why.

**Who can see your data here.** [Roles, how access is given, and how often it is reviewed.]

**Found a problem?** Write to [security@ our own domain, once it is bought]. We'll answer within one of our support hours (Monday to Friday 19:00 to 20:00 and Saturday 10:00 to 13:00, Lahore time), and we won't take action against anyone who reports in good faith.

**What we don't have:** a certification such as SOC 2 or ISO 27001.
