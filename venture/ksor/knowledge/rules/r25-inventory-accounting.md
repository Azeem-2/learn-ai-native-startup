---
type: Document
title: "Rule 25: Inventory accounting"
description: "The cost of what was sold comes from a stock count."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R25",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "margin_anomaly_points"
  ],
  "legal_references": [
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

The cost of what was sold comes from a stock count.

## When it applies

- The shop sells goods.

## Evidence needed

- A stock count with values, or good POS stock records.

## What to do

- Periodic: opening stock + net purchases + direct costs - closing stock = cost of goods sold.
- FIFO or weighted average, as approved.
- Look at a margin that moved more than the limit.

## Exceptions

None were given.

## What the AI may do

- Work out the sum and the margin.

## When to ask the customer

- Please send the stock count for the last day of the month.

## When the accountant must decide

- The method, the value of stock, and an odd margin.

## Where the product enforces it

- The close: control 11, worked out from the figures

## How it is tested

- **Right:** 200,000 + 500,000 + 20,000 - 220,000 = 500,000.
- **Stopped:** With no closing count there is no figure, and no guess.
