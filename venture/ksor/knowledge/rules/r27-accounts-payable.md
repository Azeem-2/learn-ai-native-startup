---
type: Document
title: "Rule 27: Accounts payable"
description: "A bill is a cost once, when it comes, and not again when it is paid."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R27",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

A bill is a cost once, when it comes, and not again when it is paid.

## When it applies

- A purchase on credit, or its payment.

## Evidence needed

- The invoice.

## What to do

- Keep a record for each supplier: invoices, payments, advances, part payments, credit notes and tax withheld.
- Paying a bill lowers 2010.

## Exceptions

None were given.

## What the AI may do

- Work out what is open.

## When to ask the customer

- Which bill did this pay?

## When the accountant must decide

- A balance the supplier disputes.

## Where the product enforces it

- The report: ages by supplier
- The door (`post_entry`, an open bill for the same supplier)

## How it is tested

- **Right:** A bill of 40,000 paid next month is in the costs once.
- **Stopped:** A payment posted as a new cost while the same bill is open goes to a person.
