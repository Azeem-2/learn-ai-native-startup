---
type: Document
title: "Rule 14: Sales tax treatment"
description: "Tax is separated, checked, and decided by the accountant."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R14",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [
    "L04",
    "L05",
    "L06"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Tax is separated, checked, and decided by the accountant.

## When it applies

- A document shows sales tax.

## Evidence needed

- A valid tax invoice, and the registrations of both sides.

## What to do

- Keep federal sales tax and Punjab sales tax on services apart.
- Check the regime, the registration, the invoice, the amount and whether it can be claimed back.
- Tax that can't be claimed back is part of the cost.

## Exceptions

None were given.

## What the AI may do

- Check and warn. Never decide.

## When to ask the customer

- Please send the tax invoice.

## When the accountant must decide

- Always, for the final treatment.

## Where the product enforces it

- The door (`post_entry`, tax accounts)
- The report: warnings only

## How it is tested

- **Right:** Tax that can't be claimed back stays in the cost.
- **Stopped:** Tax put on 1410 to be claimed back goes to the accountant, always.
