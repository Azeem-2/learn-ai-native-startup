---
type: Document
title: "Rule 21: Double-entry accounting"
description: "Every entry balances, exactly."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R21",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Every entry balances, exactly.

## When it applies

- Every entry.

## Evidence needed

None of its own.

## What to do

- Debits equal credits, in each currency.
- Amounts are exact decimals. There are no floats.

## Exceptions

None were given.

## What the AI may do

- Prepare balanced entries.

## When to ask the customer

This rule has no question for the customer.

## When the accountant must decide

This rule works by itself, in code.

## Where the product enforces it

- The door (`post_entry`)
- The database: a trigger on every entry

## How it is tested

- **Right:** 100.10 split into 33.37, 33.37 and 33.36 balances.
- **Stopped:** An entry that is 0.01 out is refused, also by the database.
