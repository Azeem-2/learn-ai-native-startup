---
type: Document
title: "Rule 30: Withholding taxes"
description: "Tax held back is owed to the state, and decided by the accountant."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R30",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [
    "L02"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Tax held back is owed to the state, and decided by the accountant.

## When it applies

- Pay, goods, services, contracts or rent.

## Evidence needed

- Who must withhold, the other side's status, the period, the rate, exemptions and certificates.

## What to do

- Keep tax we owe (2400) apart from tax held back from us (1400).

## Exceptions

None were given.

## What the AI may do

- Say that withholding may apply.

## When to ask the customer

- Do you have the tax certificate?

## When the accountant must decide

- Always.

## Where the product enforces it

- The door (`post_entry`, tax accounts)

## How it is tested

- **Right:** Tax a customer held back goes to 1400, through the accountant.
- **Stopped:** An entry on 2400 is never posted alone.
