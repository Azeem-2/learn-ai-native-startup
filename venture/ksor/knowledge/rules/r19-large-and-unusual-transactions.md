---
type: Document
title: "Rule 19: Large and unusual transactions"
description: "Large and strange payments get a better look."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R19",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "individual_review_above",
    "enhanced_review_from",
    "unusual_times_average",
    "supplier_history_months",
    "supplier_spike"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Large and strange payments get a better look.

## When it applies

- Every entry.

## Evidence needed

- Whatever its category needs.

## What to do

- Above the first limit, a person looks at it.
- From the second limit, the partner does.
- A payment well over the supplier's average is flagged.
- Something strange needs a person at any amount.

## Exceptions

None were given.

## What the AI may do

- Work out the averages, and flag.

## When to ask the customer

- Why was this payment larger than usual?

## When the accountant must decide

- From the second limit, and whenever something looks wrong.

## Where the product enforces it

- The door (`post_entry`)
- Approval: an alternate is refused

## How it is tested

- **Right:** An entry of 10,000.00 isn't over the first limit.
- **Stopped:** An entry of 10,000.01 needs a person, 25,000.00 needs the partner, and three payments of 9,000 to one name in a month are added up.
