---
type: Document
title: "Rule 11: Cash sales reconciliation"
description: "The cash in the till agrees with what was sold and paid."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R11",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "till_variance_max",
    "till_variance_percent"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

The cash in the till agrees with what was sold and paid.

## When it applies

- Every day with cash sales.

## Evidence needed

- The POS Z-report, the signed cashbook, or the like.

## What to do

- Opening cash + cash received - cash paid - cash put in the bank = closing cash.
- Include what the owner took or put in, and refunds.
- Write down every difference, however small.

## Exceptions

None were given.

## What the AI may do

- Work out the difference.

## When to ask the customer

- What explains this difference?

## When the accountant must decide

- Every write-off, and every difference over the limit.

## Where the product enforces it

- The door (`post_entry`, cash accounts)
- The close: control 5, worked out from the figures

## How it is tested

- **Right:** Cash sales of 50,000 allow a difference of 100, and the till is 80 short: written down and accepted.
- **Stopped:** The till is 150 short: the control fails, and no entry hides it.
