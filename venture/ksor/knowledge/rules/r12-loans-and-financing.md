---
type: Document
title: "Rule 12: Loans and financing"
description: "Borrowed money is a debt."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R12",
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

Borrowed money is a debt.

## When it applies

- Money from a bank or a lender, or a payment to one.

## Evidence needed

- The agreement, the lender's statement or the payment plan.

## What to do

- Money received is a liability (2500).
- Split each payment into principal, interest or markup, and fees.
- Islamic financing follows its own contract.

## Exceptions

None were given.

## What the AI may do

- Say that it looks like a loan. Never guess the split.

## When to ask the customer

- Please send the loan papers.

## When the accountant must decide

- Always.

## Where the product enforces it

- The door (`post_entry`)

## How it is tested

- **Right:** An instalment of 65,000 split by the payment plan goes to the accountant with its parts.
- **Stopped:** Loan money posted as a sale goes to a person with a warning.
