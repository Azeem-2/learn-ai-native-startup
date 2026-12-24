---
type: Document
title: "Rule 10: Card sales and merchant fees"
description: "A card sale is the full price the customer paid."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R10",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "match_card_days"
  ],
  "legal_references": [
    "L04"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

A card sale is the full price the customer paid.

## When it applies

- A settlement from a card machine or a wallet.

## Evidence needed

- The merchant's settlement report and the POS sales report.

## What to do

- Record the gross sale. Show fees, refunds, chargebacks and tax on their own lines.
- When the sale is already in the books, the settlement clears 1040. It isn't a second sale.
- Money from the bank is never treated as a new sale by itself.

## Exceptions

None were given.

## What the AI may do

- Work out gross, less the deductions, against what arrived.

## When to ask the customer

- Please send the settlement report.

## When the accountant must decide

- The report and the bank disagree.

## Where the product enforces it

- The door (`post_entry`)
- The close: control 4, worked out from the figures

## How it is tested

- **Right:** 100,000 gross, 2,000 fees and 32,000 refunded is 66,000 received, and all three are shown.
- **Stopped:** The 66,000 on the bank posted as sales goes to a person.
