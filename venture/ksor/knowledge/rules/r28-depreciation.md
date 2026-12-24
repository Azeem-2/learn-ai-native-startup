---
type: Document
title: "Rule 28: Depreciation"
description: "An asset's cost is spread over its life."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R28",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [
    "L02",
    "L11",
    "L14"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

An asset's cost is spread over its life.

## When it applies

- An asset in use.

## Evidence needed

- The list of assets: dates, cost, life, value at the end and method.

## What to do

- Straight line or reducing balance, as approved.
- Keep tax depreciation in its own schedule.
- No tax rate is used before it is verified.

## Exceptions

None were given.

## What the AI may do

- Work out the month's share.

## When to ask the customer

This rule has no question for the customer.

## When the accountant must decide

- The method, the life and the value at the end.

## Where the product enforces it

- The door (`post_entry`, asset accounts)

## How it is tested

- **Right:** 120,000 over 5 years is 2,000 a month, and the last month makes it exact.
- **Stopped:** No tax rate is in the product, so no tax depreciation is worked out.
