---
type: Document
title: "Rule 33: Separation of duties"
description: "The one who prepares isn't the one who approves."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R33",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "close_by_working_day",
    "review_minutes_per_100"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

The one who prepares isn't the one who approves.

## When it applies

- Every entry and every month.

## Evidence needed

None of its own.

## What to do

- The AI prepares. The customer explains. The accountant approves.
- Everything the AI makes is provisional until the month is signed, bank fees too.

## Exceptions

None were given.

## What the AI may do

- Prepare. Never approve.

## When to ask the customer

This rule has no question for the customer.

## When the accountant must decide

- The month, always.

## Where the product enforces it

- Approval: only a person with a current, written authority
- The database: a month can't be locked without such an approval

## How it is tested

- **Right:** The partner signs a month that the AI prepared.
- **Stopped:** The AI, the owner, a reviewer with no written authority and the person who asked are all refused.
