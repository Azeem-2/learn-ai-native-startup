---
type: Document
title: "Rule 29: Cash control"
description: "Cash on paper is cash in the box."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R29",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "till_variance_max"
  ],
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

Cash on paper is cash in the box.

## When it applies

- Cash comes in or goes out.

## Evidence needed

- A count, and the cashbook.

## What to do

- Compare the count with the books.
- Cash can't be below zero.
- A cost stays a cost in the books even when tax may not allow it because it was paid in cash.

## Exceptions

None were given.

## What the AI may do

- Flag cash below zero, and large cash payments.

## When to ask the customer

- How was this paid, when the till didn't have enough?

## When the accountant must decide

- Every difference with no explanation.

## Where the product enforces it

- The door (`post_entry`)
- The close: control 5

## How it is tested

- **Right:** A cash payment the till can cover raises no cash warning.
- **Stopped:** One that would take the till below zero goes to a person, and cash below zero stops the close.
