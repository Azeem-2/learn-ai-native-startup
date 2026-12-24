---
type: Document
title: "Rule 44: Active Taxpayer List and tax status"
description: "Tax status is looked up, dated and never assumed."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "decided in the later clarification". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R44",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "decided in the later clarification",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [
    "L02",
    "L04"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Tax status is looked up, dated and never assumed.

## When it applies

- A supplier or customer whose tax status matters.

## Evidence needed

- The status, the number, the day, the source, the period and the result.

## What to do

- Being on the income tax list, being registered for sales tax and being active for sales tax are three different things.
- A tax number printed on a bill proves nothing.

## Exceptions

None were given.

## What the AI may do

- Look it up through an authorized source, when there is one, and warn.

## When to ask the customer

- Please send your supplier's registration certificate.

## When the accountant must decide

- Every decision on withholding or on claiming tax back.

## Where the product enforces it

- The close: control 12 says that nobody recorded a check
- There is no automatic lookup yet

## How it is tested

- **Right:** A check that a person made is written down with its source and date.
- **Stopped:** With no check, the status is "not checked". It is never "active".
