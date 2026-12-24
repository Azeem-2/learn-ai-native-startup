---
type: Document
title: "Rule 7: Business expenses paid personally"
description: "A real cost counts, whoever paid it."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R07",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "receipt_above"
  ],
  "legal_references": [
    "L01"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

A real cost counts, whoever paid it.

## When it applies

- The owner paid for the shop from their own pocket.

## Evidence needed

- A receipt or a voucher, and the owner's word for it.

## What to do

- Debit the cost, the asset or the stock. Credit the owner's account.
- Paying the owner back clears that balance. It is never a cost again.

## Exceptions

None were given.

## What the AI may do

- Prepare both entries.

## When to ask the customer

- Did you pay this yourself? Please send the receipt.

## When the accountant must decide

- Always, because the owner's account moves.

## Where the product enforces it

- The door (`post_entry`)

## How it is tested

- **Right:** A cost of 3,000 paid by the owner, then paid back, is in the costs once.
- **Stopped:** Paying the owner back on an expense account goes to a person.
