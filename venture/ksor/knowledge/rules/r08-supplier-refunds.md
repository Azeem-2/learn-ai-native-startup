---
type: Document
title: "Rule 8: Supplier refunds"
description: "Money a supplier gives back makes the purchase cheaper. It isn't a sale."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R08",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [
    "L04"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Money a supplier gives back makes the purchase cheaper. It isn't a sale.

## When it applies

- Money comes in from a supplier.

## Evidence needed

- The first purchase, and the credit note.

## What to do

- Match the refund with the first purchase.
- Reduce the cost, the stock, the asset or what we owe.
- Change the sales tax claimed only after the accountant saw a valid credit note.

## Exceptions

- A refund for an earlier month needs a decision about the month and whether it is material.

## What the AI may do

- Suggest which purchase it belongs to.

## When to ask the customer

- Which purchase is this refund for?

## When the accountant must decide

- Every refund with tax on it, and every refund for a closed month.

## Where the product enforces it

- The door (`post_entry`)

## How it is tested

- **Right:** A refund of 2,500 that lowers purchases is accepted once a person agrees.
- **Stopped:** A refund posted as a sale goes to a person.
