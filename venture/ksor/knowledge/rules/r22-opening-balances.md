---
type: Document
title: "Rule 22: Opening balances"
description: "A month starts where the last one ended."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R22",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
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

A month starts where the last one ended.

## When it applies

- A new customer, or a new month.

## Evidence needed

- The approved closing balances of the month before, or reliable opening records.

## What to do

- Compare the opening balances with the last approved ones.
- A tax wealth statement isn't a trial balance.

## Exceptions

None were given.

## What the AI may do

- Compare, and show the difference.

## When to ask the customer

- Please send last year's closing balances.

## When the accountant must decide

- Every opening entry.

## Where the product enforces it

- The close: control 1
- The door (`post_entry`, owner accounts)

## How it is tested

- **Right:** The month before was closed here, so its balances carry over.
- **Stopped:** With no closed month before, the close waits until the accountant confirms the opening balances.
