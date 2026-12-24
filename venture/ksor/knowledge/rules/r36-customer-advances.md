---
type: Document
title: "Rule 36: Customer advances"
description: "Money for something not delivered yet isn't a sale."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R36",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Money for something not delivered yet isn't a sale.

## When it applies

- A customer pays before they get the goods.

## Evidence needed

- The order, and the delivery date.

## What to do

- Record it in 2100.
- It becomes a sale when the goods are handed over.

## Exceptions

None were given.

## What the AI may do

- Flag words such as advance, deposit and booking.

## When to ask the customer

- When will this order be delivered?

## When the accountant must decide

- A large advance, or one nobody collects.

## Where the product enforces it

- The door (`post_entry`)

## How it is tested

- **Right:** 150,000 for a wedding cake next month is in 2100, and a sale on the day of delivery.
- **Stopped:** The same money posted as a sale goes to a person.
