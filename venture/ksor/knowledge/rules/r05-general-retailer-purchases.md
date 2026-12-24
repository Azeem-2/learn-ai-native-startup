---
type: Document
title: "Rule 5: General retailer purchases"
description: "A supermarket bill is split into what it really was."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R05",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "split_invoice_above",
    "receipt_above"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

A supermarket bill is split into what it really was.

## When it applies

- A supermarket, an online marketplace or a wholesaler who sells everything.

## Evidence needed

- The bill, with its lines.

## What to do

- Separate goods for resale, things the shop uses, equipment and personal items.
- Split by invoice line above the limit.

## Exceptions

- Small amounts may follow the simpler evidence the accountant approves. Tax papers are always needed where the law asks.

## What the AI may do

- Ask what it was.

## When to ask the customer

- Was this for the shop, or for home?

## When the accountant must decide

- A mixed bill where the split is disputed.

## Where the product enforces it

- The door (`post_entry`)

## How it is tested

- **Right:** A bill of 5,000 with its receipt, split into stock and drawings, goes to the accountant with both parts shown.
- **Stopped:** A bill of 2,500 from a general shop on one account with no receipt goes to a person.
