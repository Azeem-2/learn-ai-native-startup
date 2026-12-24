---
type: Document
title: "Rule 20: Unresolved transactions"
description: "What we don't know is shown as unknown."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R20",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "suspense_days",
    "suspense_at_close",
    "material_open_at_close",
    "minor_exceptions_max",
    "minor_exception_up_to",
    "minor_total_up_to",
    "minor_total_percent",
    "materiality_revenue_percent",
    "materiality_profit_percent",
    "materiality_max",
    "materiality_no_profit"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

What we don't know is shown as unknown.

## When it applies

- Nobody can say yet what a payment was.

## Evidence needed

- What was asked, and what was answered.

## What to do

- Use 2910 for money out and 2920 for money in.
- Never use a general expense, drawings or sales for it.
- Moving it later needs evidence and the accountant.

## Exceptions

- Minor, written-down exceptions may stay within the limits.

## What the AI may do

- Ask. Never clear it to make a report look clean.

## When to ask the customer

- What was this payment for?

## When the accountant must decide

- After the days allowed, and for every move out of these accounts.

## Where the product enforces it

- The door (`post_entry`, `close_period`)
- The close: controls 14 to 16

## How it is tested

- **Right:** Three minor exceptions of 800 may stay, when the shop's costs are high enough.
- **Stopped:** A balance on 2910 stops the close, and so does a fourth minor exception.
