---
type: Document
title: "Rule 17: Foreign currency transactions"
description: "The books are in rupees, at the rate of that day."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R17",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [
    "L14",
    "L03"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

The books are in rupees, at the rate of that day.

## When it applies

- Any amount in another currency.

## Evidence needed

- The currency, the rate, where the rate came from and the date.

## What to do

- Show the foreign amount, its value in rupees, the bank's fees and the gain or loss.
- A tax rate of exchange is checked on its own.

## Exceptions

None were given.

## What the AI may do

- Work out the rupee value from a rate someone gave.

## When to ask the customer

- Which rate did the bank use?

## When the accountant must decide

- Always.

## Where the product enforces it

- The door (`post_entry`)

## How it is tested

- **Right:** USD 400 at 280.50 is 112,200.00, with the bank's fee on its own line.
- **Stopped:** An entry in USD in a rupee company goes to a person.
