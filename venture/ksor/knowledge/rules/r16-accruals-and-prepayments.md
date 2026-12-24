---
type: Document
title: "Rule 16: Accruals and prepayments"
description: "A cost belongs to the months it is for."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R16",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "prepayment_from"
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

A cost belongs to the months it is for.

## When it applies

- A payment covers other months, or a cost has no bill yet.

## Evidence needed

- The bill, the policy or the contract, with its dates.

## What to do

- Spread a year of insurance or rent over its months, through 1300.
- A small prepayment may be simplified where the accountant allows it, if nothing material goes wrong.

## Exceptions

None were given.

## What the AI may do

- Work out the share for each month.

## When to ask the customer

- Which months does this cover?

## When the accountant must decide

- Every material accrual.

## Where the product enforces it

- The door (`post_entry`)

## How it is tested

- **Right:** 120,000 of insurance for a year is 10,000 a month, and the twelve parts add up.
- **Stopped:** A payment that says it is for a year, all in one month's costs, goes to a person.
