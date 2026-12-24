---
type: Document
title: "Rule 4: Supplier-based classification"
description: "A supplier's history helps, and proves nothing."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R04",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "auto_post_up_to",
    "individual_review_above"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

A supplier's history helps, and proves nothing.

## When it applies

- The name was seen before.

## Evidence needed

- At least one earlier entry a person accepted.

## What to do

- A verified supplier who sells one kind of thing may get the same account again, within the limit.
- A supplier who sells several kinds needs the receipt.
- What was bought decides, and not who sold it: a printer from a stationery shop is equipment.

## Exceptions

None were given.

## What the AI may do

- Suggest the usual account.

## When to ask the customer

- The supplier sells several kinds of thing and there is no receipt.

## When the accountant must decide

- The purchase doesn't fit what this supplier usually sells.

## Where the product enforces it

- The door (`post_entry`)

## How it is tested

- **Right:** The same flour supplier, the same account and a usual amount raise no supplier warning.
- **Stopped:** The same supplier on another account goes to a person.
