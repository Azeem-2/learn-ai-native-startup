---
type: Document
title: "Rule 38: Accrued liabilities"
description: "A cost counts in its month, even before the bill."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R38",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "prepayment_from"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

A cost counts in its month, even before the bill.

## When it applies

- The month ends and a cost has no bill.

## Evidence needed

- How it was estimated, and later the real bill.

## What to do

- Record it in 2200.
- Turn it round, or settle it, when the bill comes.

## Exceptions

None were given.

## What the AI may do

- Suggest usual bills that are missing this month.

## When to ask the customer

- Has the electricity bill for March come?

## When the accountant must decide

- Always, at the month's end.

## Where the product enforces it

- The door (`post_entry`, 2200)

## How it is tested

- **Right:** An estimate of 18,000 for electricity goes to the accountant with how it was worked out.
- **Stopped:** An accrual is never posted alone.
