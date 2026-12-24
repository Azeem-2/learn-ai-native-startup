---
type: Document
title: "Rule 15: Payroll"
description: "Pay follows the approved register, not the bank."
status: draft
ksor:
  audience: [public]
---

**Draft. Not approved.** The accountant's answer, as the founder reported it, was "approved with modifications". That was about the idea, and not about this text. Only the expert can approve this version.

```json rule
{
  "id": "R15",
  "version": "1.1.0-draft",
  "source": "founder-brief-2026-12-14",
  "source_decision": "approved with modifications",
  "entity_types": "All",
  "business_types": "All",
  "thresholds": [],
  "legal_references": [
    "L08",
    "L09",
    "L02"
  ],
  "effective_from": null,
  "status": "draft",
  "approving_authority": "human:expert",
  "approval_evidence": null
}
```

## Purpose

Pay follows the approved register, not the bank.

## When it applies

- Pay, an advance to staff, or a deduction.

## Evidence needed

- The approved payroll register.

## What to do

- Separate gross pay, deductions, the employer's share, tax on pay, net pay and advances.
- Check EOBI and Punjab social security where they apply.

## Exceptions

None were given.

## What the AI may do

- Work out gross less deductions, and compare it with what was paid.

## When to ask the customer

- Please send the payroll register.

## When the accountant must decide

- Always.

## Where the product enforces it

- The door (`post_entry`)
- Access: payroll accounts are hidden from viewers, and from reviewers with no written authority
- The close: control 10

## How it is tested

- **Right:** Gross 120,000 less 20,000 is net 100,000, and the register agrees.
- **Stopped:** An advance of 50,000 posted as wages goes to the accountant, and other staff can't see it.
