---
type: Document
title: "Rule 32: Audit trail"
description: "Anyone can see who did what, when and why."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R32",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "keep_records_years"
  ],
  "legal_references": [
    "L01",
    "L02",
    "L03"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Anyone can see who did what, when and why.

## When it applies

- Every change.

## Evidence needed

None of its own.

## What to do

- Write down who or which AI, when, the old and the new value, why, the evidence, the rule's version and the approval.
- Nothing in this record is changed or removed.

## Exceptions

- Erasing a customer's data on their request keeps the proof that it was erased.

## What the AI may do

- Everything the AI does is written down by code, and not by the AI.

## When to ask the customer

This rule has no question for the customer.

## When the accountant must decide

This rule works by itself, in code.

## Where the product enforces it

- The door: `door_records`
- The database: no right to change or delete

## How it is tested

- **Right:** One posting leaves a decision, an approval by name, an intent and an outcome.
- **Stopped:** The product's own database login can't change or delete a record of it.
