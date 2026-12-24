---
type: Document
title: "Rule 40: Authorized corrections"
description: "A correction is added. The first entry stays."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R40",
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

A correction is added. The first entry stays.

## When it applies

- Something in the books is wrong.

## Evidence needed

- Why it is wrong, and the papers.

## What to do

- Post an entry that takes the first one back, and then the right one.
- Both name the reason.

## Exceptions

None were given.

## What the AI may do

- Prepare the correction. Never approve it.

## When to ask the customer

This rule has no question for the customer.

## When the accountant must decide

- Always.

## Where the product enforces it

- The door (`post_entry`)
- The database: no right to change an entry

## How it is tested

- **Right:** A correction shows the reviewer which entry it takes back.
- **Stopped:** The AI's own correction waits for a person, and the first entry can't be changed.
