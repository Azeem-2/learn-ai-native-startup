---
type: Document
title: "Rule 34: Data confidentiality"
description: "The customer's books stay private."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R34",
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

The customer's books stay private.

## When it applies

- All customer data.

## Evidence needed

None of its own.

## What to do

- Encrypted on the way and where it is kept.
- Never used to train a model without the customer's yes.
- A suspicion of fraud is shown only to the accountant.

## Exceptions

None were given.

## What the AI may do

- Read only what the person it works for may read.

## When to ask the customer

This rule has no question for the customer.

## When the accountant must decide

This rule works by itself, in code.

## Where the product enforces it

- Access: confidential exceptions
- The logs: IDs, never contents

## How it is tested

- **Right:** The accountant sees a confidential warning.
- **Stopped:** The owner, a viewer and the AI don't see it, and don't see that it exists.
