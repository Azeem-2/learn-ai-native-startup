---
type: Document
title: "Rule 39: Duplicate statement imports"
description: "A statement can be sent twice without harm."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved in principle". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R39",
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

A statement can be sent twice without harm.

## When it applies

- A statement file arrives.

## Evidence needed

- The file, the account, the bank's own IDs and what was imported before.

## What to do

- The same file again adds nothing, and we say when it came before.
- A statement that overlaps adds only its new lines.
- Every real movement is kept.
- A line that may be a double, with no bank ID to tell, is added and flagged.

## Exceptions

None were given.

## What the AI may do

- Compare, and say what is new.

## When to ask the customer

- Is this the same payment, or another one?

## When the accountant must decide

- A possible double that nobody can settle.

## Where the product enforces it

- The import: file hash and history
- The database: one line for each bank ID

## How it is tested

- **Right:** 1 to 15 March, then 10 to 31 March: only the new lines are added.
- **Stopped:** The same file twice, at the same moment, adds each line once.
