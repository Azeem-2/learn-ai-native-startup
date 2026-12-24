---
type: Document
title: "Rule 6: Personal spending"
description: "The owner's own spending isn't a cost of the shop."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R06",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [
    "L01",
    "L07"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

The owner's own spending isn't a cost of the shop.

## When it applies

- A payment that may be for the owner, a partner or a director.

## Evidence needed

- The owner's answer, and papers where there are any.

## What to do

- Sole proprietor: owner drawings (3020).
- Partnership: the account of the partner it was for (3021, 3022 and so on).
- Company: director accounts (1150, 2150), with a legal check. Never drawings.

## Exceptions

None were given.

## What the AI may do

- Flag that a payment looks personal. Never decide it.

## When to ask the customer

- Was this for the shop, or for you?

## When the accountant must decide

- Always: every entry on an owner, partner or director account.

## Where the product enforces it

- The door (`post_entry`)
- The chart: a company has no drawings account

## How it is tested

- **Right:** School fees go to the accountant as drawings.
- **Stopped:** School fees on an expense account, and drawings in a company's books, are never posted alone.
