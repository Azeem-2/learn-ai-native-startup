# Open points (exceptions)

> **Draft 1.1.0. Not approved.** The accountant hasn't seen or approved this text.

An open point is something about a month that nobody has settled yet. Each one names its rule.

## Minor or material

| | Minor | Material |
| --- | --- | --- |
| What | Up to PKR 1,000.00, with a known amount | Anything bigger, anything with no amount, and anything confidential |
| A month can close with it | Yes: at most 3, and together at most PKR 2,500.00 or 0.5 percent of the month's running costs, whichever is less | No |

For a shop with no profit, the formula for "material" isn't decided (P1 in `14-pending-decisions.json`). Until it is, the product shows no amount, and an open point over the minor limit blocks the close.

## Who opens and settles one

- The product opens one when two statement files seem to have the same payment under different words.
- The accountant opens any other.
- Only the accountant settles one, with what was decided and the name of the paper behind it. The owner, staff and AI can't.

## Suspicions

A suspicion, such as changed till slips, is **confidential**. Only people with the accountant's authority see it. Everyone else sees an ordinary "Waiting for the accountant to check it", the same words as for any check that isn't done. It isn't in the reports, the messages, the audit log the owner reads, or what an AI app can reach.

The product never says that someone did something wrong. It shows what doesn't fit, and a person decides.

**One thing to decide with a lawyer:** the operator who runs Ledger Desk can end an authority but can't read these notes through the product. Someone with direct access to the database could. Who may have that access, and what the customer's agreement says about a suspicion, isn't settled.

## The unresolved accounts

Money nobody can explain goes to 2900, 2910 or 2920, and never to a general cost. They must be zero when a month closes. How they are shown in reports isn't decided (P4).
