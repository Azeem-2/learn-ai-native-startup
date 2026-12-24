---
type: Document
title: "Rule 26: Accounts receivable"
description: "We know who owes the shop, and for how long."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R26",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [
    "L02"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

We know who owes the shop, and for how long.

## When it applies

- A sale on credit, or a payment for one.

## Evidence needed

- The invoice, and who paid.

## What to do

- Keep a record for each customer: sales, payments, credits and what is open.
- Group by age: 0 to 30, 31 to 60, 61 to 90, and over 90 days.

## Exceptions

None were given.

## What the AI may do

- Work out the ages. Suggest which invoice a payment settles.

## When to ask the customer

- Which invoice is this payment for?

## When the accountant must decide

- A write-off.

## Where the product enforces it

- The report: ages by customer
- The door (`post_entry`, write-off account)

## How it is tested

- **Right:** A payment of 6,000 on an invoice of 10,000 leaves 4,000 in its age group.
- **Stopped:** A write-off goes to the accountant, and two customers with similar names aren't mixed.
