---
type: Document
title: "Rule 23: Bank reconciliation"
description: "The books and the bank agree to the paisa."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R23",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "bank_difference"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

The books and the bank agree to the paisa.

## When it applies

- Every business bank, merchant and wallet account.

## Evidence needed

- A complete statement with its closing balance.

## What to do

- What can't be explained is 0.00.
- Write down real timing differences, such as a cheque nobody has cashed yet.
- Never post an entry only to make it fit.

## Exceptions

None were given.

## What the AI may do

- Prepare the reconciliation.

## When to ask the customer

- Please send the statement for this account.

## When the accountant must decide

- Any difference that stays.

## Where the product enforces it

- The close: control 3

## How it is tested

- **Right:** Books 95,000, the bank 100,000 and an uncashed cheque of 5,000: explained.
- **Stopped:** The same with a cheque of 4,999.99 stops the close.
