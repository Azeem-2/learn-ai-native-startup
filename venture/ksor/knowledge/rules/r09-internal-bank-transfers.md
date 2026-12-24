---
type: Document
title: "Rule 9: Internal bank transfers"
description: "Moving your own money is neither income nor cost."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R09",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved in principle",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [
    "match_transfer_days"
  ],
  "legal_references": [],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Moving your own money is neither income nor cost.

## When it applies

- Money leaves one account of the business and arrives in another.

## Evidence needed

- Both bank lines.

## What to do

- Match equal and opposite lines within the limit.
- Use 1090 while only one side has arrived. It ends at zero.
- A transfer to a personal account is rule 6.

## Exceptions

None were given.

## What the AI may do

- Suggest the pair.

## When to ask the customer

- Whose account is this?

## When the accountant must decide

- The other account is a person's own.

## Where the product enforces it

- The door (`post_entry`)
- The report: what is left on 1090 is shown

## How it is tested

- **Right:** Bank to wallet through 1090 leaves 1090 at zero and profit unchanged.
- **Stopped:** A transfer posted to income or to a cost goes to a person.
