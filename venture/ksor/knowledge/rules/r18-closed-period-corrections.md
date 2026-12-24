---
type: Document
title: "Rule 18: Closed-period corrections"
description: "A signed month doesn't change behind anyone's back."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R18",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "restatement_needs_partner",
    "materiality_max"
  ],
  "legal_references": [
    "L01",
    "L10",
    "L11",
    "L12",
    "L13",
    "L14"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

A signed month doesn't change behind anyone's back.

## When it applies

- Anything that would change a closed month.

## Evidence needed

- The reason, and the papers behind it.

## What to do

- The month is locked in the database.
- A small mistake is corrected in an open month, in the open.
- A material one is restated under the framework that applies.
- Opening a month again keeps the first report, the first entries, the reason, who agreed, the correction, the new report and the new approval.

## Exceptions

- Not every old mistake is a cost of this month.

## What the AI may do

- Prepare a correction. Never open a month.

## When to ask the customer

This rule has no question for the customer.

## When the accountant must decide

- Always.

## Where the product enforces it

- The database: no entry in a closed month
- The door (`reopen_period`)
- The report keeps every version

## How it is tested

- **Right:** The partner agrees to open March, with a reason. The first report is still there afterwards.
- **Stopped:** An entry dated in a closed month is refused by the product, and by the database if the product is bypassed.
