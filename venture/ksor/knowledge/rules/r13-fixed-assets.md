---
type: Document
title: "Rule 13: Fixed assets"
description: "Something that lasts for years isn't one month's cost."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R13",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "capitalize_from",
    "useful_life_over_years"
  ],
  "legal_references": [
    "L02",
    "L10",
    "L11",
    "L13",
    "L14"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Something that lasts for years isn't one month's cost.

## When it applies

- A purchase from the limit up, that lasts over a year.

## Evidence needed

- The invoice, what the thing is, and the day it was ready to use.

## What to do

- Record it in 1500, and in the list of assets.
- Add up purchases that make one asset or one installation.
- Repairs are a cost. A real improvement may be an asset.
- Keep tax depreciation apart.

## Exceptions

- A deposit for equipment is an advance (rule 37).

## What the AI may do

- Flag a large purchase.

## When to ask the customer

- What was bought, and how long will it last?

## When the accountant must decide

- Always.

## Where the product enforces it

- The door (`post_entry`)

## How it is tested

- **Right:** A fridge of 85,000 goes to the accountant as an asset.
- **Stopped:** The same fridge posted as repairs goes to a person as a possible asset.
