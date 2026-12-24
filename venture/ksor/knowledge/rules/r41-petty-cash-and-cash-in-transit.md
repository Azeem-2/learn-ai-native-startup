---
type: Document
title: "Rule 41: Petty cash and cash-in-transit"
description: "Each box of cash is counted on its own."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "decided in the later clarification". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R41",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "decided in the later clarification",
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

Each box of cash is counted on its own.

## When it applies

- Cash in the till, in petty cash or on its way to the bank.

## Evidence needed

- A count, and vouchers.

## What to do

- Keep 1010, 1020 and 1025 apart, and check each.
- Moving cash between them is neither income nor cost.

## Exceptions

None were given.

## What the AI may do

- Prepare drafts and warnings.

## When to ask the customer

- Was this cash put in the bank, and when?

## When the accountant must decide

- Every write-off and every correction of cash.

## Where the product enforces it

- The door (`post_entry`, cash accounts)
- The close: control 5

## How it is tested

- **Right:** The bank gives 20,000 for petty cash: 1020 goes up and 1030 goes down.
- **Stopped:** Cash that leaves with no paper goes to a person at any amount.
