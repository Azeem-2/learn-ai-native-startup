---
type: Document
title: "Rule 43: Cash payment tax-disallowance alerts"
description: "Warn early about cash payments that tax may not allow."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "decided in the later clarification". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R43",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "decided in the later clarification",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "cash_tax_head_total",
    "cash_tax_single"
  ],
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

Warn early about cash payments that tax may not allow.

## When it applies

- A cost is paid in cash.

## Evidence needed

- How it was paid.

## What to do

- Warn when one cash payment, or the total under one account, is over the reported amounts.
- Never change the books because of it.
- The accountant reported exceptions: up to 25,000, utility bills, freight, travel, postage, and taxes, duties, fees and fines.

## Exceptions

- The exceptions above. The exact words, the time over which to add up and the rules for companies aren't verified.

## What the AI may do

- Warn. Never work out a disallowance.

## When to ask the customer

- Can you pay this supplier through the bank from now on?

## When the accountant must decide

- The decision, always.

## Where the product enforces it

- The report: a warning, with no amount of tax

## How it is tested

- **Right:** Cash payments of 55,000 a week to a supplier give a warning in the tax part of the report.
- **Stopped:** The cost stays in the books in full, and utilities give no warning.
