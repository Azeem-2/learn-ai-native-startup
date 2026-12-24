---
type: Document
title: "Rule 35: Business data separation"
description: "One business never sees another's books."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R35",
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

One business never sees another's books.

## When it applies

- Every read and every change.

## Evidence needed

None of its own.

## What to do

- The company comes from the sign-in, and never from what someone types.
- Two businesses of one owner are two sets of books, even with one bank account between them.

## Exceptions

None were given.

## What the AI may do

- Work for one company at a time.

## When to ask the customer

- Which of your businesses was this for?

## When the accountant must decide

- A bank account shared by two businesses.

## Where the product enforces it

- The database: a wall on every table
- The cross-tenant tests

## How it is tested

- **Right:** Each business reads its own closing checks.
- **Stopped:** Every attack from the other company finds nothing.
