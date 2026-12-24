---
type: Document
title: "Rule 1: Bank transaction allocation"
description: "Every bank line ends up somewhere a person can find it."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R01",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "auto_post_up_to"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Every bank line ends up somewhere a person can find it.

## When it applies

- Any line on a business bank, merchant or wallet statement.

## Evidence needed

- The statement line.
- Whatever the category itself needs (rule 31).

## What to do

- Link the line to an entry that exists, or split it over one or more accounts, or keep it as a written-down unresolved item.
- The parts of a split add up to the bank line exactly.
- Never assume that one line is one entry.

## Exceptions

- A line with no answer goes to rule 20, and never to a general expense account.

## What the AI may do

- Prepare a provisional entry only for a verified, repeating name, with the same kind of wording and a usual amount, up to the limit, once this rule is approved.
- Ask about everything else.

## When to ask the customer

- The name is new.
- The words don't say what it was for.

## When the accountant must decide

- The split isn't clear from the papers.

## Where the product enforces it

- The door (`post_entry`)
- The database: an entry must balance
- The close: a line with no entry stops it

## How it is tested

- **Right:** One payment of 12,000 split into 7,000 of stock and 5,000 of rent adds up, and can be posted.
- **Stopped:** A split that adds up to 11,999 is refused, and a new name is never posted alone.

## What the product may do once this is approved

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
