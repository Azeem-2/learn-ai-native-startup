---
type: Document
title: "Rule 2: Duplicate transaction prevention"
description: "The same money is in the books once."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R02",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "match_card_days",
    "match_transfer_days",
    "match_cheque_days"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

The same money is in the books once.

## When it applies

- Any new entry or imported line.

## Evidence needed

- Account, date, exact amount, bank reference and cheque number, where there are any.

## What to do

- Tell three things apart: the same line brought in twice, a payment that is right to repeat, and a supplier really paid twice.
- A real second payment stays in the books as its own bank movement, and is followed up to get it back.

## Exceptions

- Two equal payments on one day can both be right. A person says so.

## What the AI may do

- Find likely doubles, and say what is the same and what is different.

## When to ask the customer

- Was this paid twice on purpose?

## When the accountant must decide

- A supplier was really paid twice.

## Where the product enforces it

- The door (`post_entry`, same day and near days)
- The import: one bank ID is stored once

## How it is tested

- **Right:** Two bank lines for the same 180,000 both stay, and the second waits for a person with a warning.
- **Stopped:** The same file sent twice adds nothing the second time.
