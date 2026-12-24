---
type: Document
title: "Rule 31: Supporting evidence"
description: "Every entry can be traced to a paper."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R31",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "receipt_above",
    "receipt_chase_from",
    "sampling_up_to",
    "sampling_min_percent",
    "sampling_min_count",
    "enhanced_sampling_percent"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Every entry can be traced to a paper.

## When it applies

- Every entry.

## Evidence needed

- A receipt or equal evidence above the limit.
- Always, for tax, assets, loans, the owner's money and anything risky.
- For bank fees, the statement is enough.

## What to do

- Link the paper to the entry.
- Write down what is missing, and follow it up.

## Exceptions

- Small, low-risk amounts below the second limit aren't chased.

## What the AI may do

- Match papers to entries, and list what is missing.

## When to ask the customer

- Please send the invoice for this payment.

## When the accountant must decide

- A risky entry with no paper.

## Where the product enforces it

- The door (`post_entry`)
- The close: control 7

## How it is tested

- **Right:** A bank fee of 1,500 on the statement needs no receipt.
- **Stopped:** A payment of 1,000.01 with no receipt goes to a person, and is on the close's list.
