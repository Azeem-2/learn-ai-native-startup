---
type: Document
title: "Rule 3: Ambiguous transaction matching"
description: "A match rests on more than an equal amount."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R03",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "match_card_days",
    "match_transfer_days",
    "match_cheque_days"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

A match rests on more than an equal amount.

## When it applies

- A bank line and an entry show the same money.

## Evidence needed

- Invoice and bank references, name, dates, currency, open balances and papers.

## What to do

- Match when a name or a reference agrees and the days are within the limit for that kind of payment.
- Never choose between several that fit by amount alone.

## Exceptions

None were given.

## What the AI may do

- Suggest a match, and say what agrees.

## When to ask the customer

- The words say only ATM, IBFT, TRANSFER or CASH.
- Several entries fit.

## When the accountant must decide

- Papers disagree about what the payment settles.

## Where the product enforces it

- The door (`match_bank_line`)
- The close: several that fit become a question

## How it is tested

- **Right:** A cheque that clears 30 days later with the same number is matched.
- **Stopped:** Two entries of the same amount become a question, and an equal amount with another name goes to a person.

## What the product may do once this is approved

This block does nothing while the rule is a draft.

```json policy
[
  {
    "kind": "applies_in",
    "country": "PK"
  },
  {
    "kind": "match_window",
    "days": 45,
    "method": "cheque"
  },
  {
    "kind": "match_window",
    "days": 5,
    "method": "card",
    "working": true
  },
  {
    "kind": "match_window",
    "days": 2,
    "method": "transfer",
    "working": true
  }
]
```
