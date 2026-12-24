# Where each rule came from

> **Draft. The accountant hasn't approved any of this.** It is made from the founder's summary of the accountant's answers (`provenance.md`). Made by `product/scripts/build-rules-package.ts`: change the source, not this file.

There is one source for every rule: the founder's written summary of 2026-12-14. The accountant's own papers aren't in this repository, and nobody here has seen them. "The answer" is what the founder says the accountant answered about the idea, and not an approval of this text. No law has been checked: 14 are listed in `08-legal-registry.json`, all unverified.

| Rule | Title | Source | The answer, as reported | Limits it uses | Laws it names | File |
| --- | --- | --- | --- | --- | --- | --- |
| R01 | Bank transaction allocation | founder-brief-2026-12-14 | approved with modifications | auto_post_up_to | none | `r01-bank-transaction-allocation.md` |
| R02 | Duplicate transaction prevention | founder-brief-2026-12-14 | approved in principle | match_card_days, match_transfer_days, match_cheque_days | none | `r02-duplicate-transaction-prevention.md` |
| R03 | Ambiguous transaction matching | founder-brief-2026-12-14 | approved with modifications | match_card_days, match_transfer_days, match_cheque_days | none | `r03-ambiguous-transaction-matching.md` |
| R04 | Supplier-based classification | founder-brief-2026-12-14 | approved with modifications | auto_post_up_to, individual_review_above | none | `r04-supplier-based-classification.md` |
| R05 | General retailer purchases | founder-brief-2026-12-14 | approved with modifications | split_invoice_above, receipt_above | none | `r05-general-retailer-purchases.md` |
| R06 | Personal spending | founder-brief-2026-12-14 | approved in principle | none | L01, L07 | `r06-personal-spending.md` |
| R07 | Business expenses paid personally | founder-brief-2026-12-14 | approved with modifications | receipt_above | L01 | `r07-business-expenses-paid-personally.md` |
| R08 | Supplier refunds | founder-brief-2026-12-14 | approved with modifications | none | L04 | `r08-supplier-refunds.md` |
| R09 | Internal bank transfers | founder-brief-2026-12-14 | approved in principle | match_transfer_days | none | `r09-internal-bank-transfers.md` |
| R10 | Card sales and merchant fees | founder-brief-2026-12-14 | approved with modifications | match_card_days | L04 | `r10-card-sales-and-merchant-fees.md` |
| R11 | Cash sales reconciliation | founder-brief-2026-12-14 | approved with modifications | till_variance_max, till_variance_percent | none | `r11-cash-sales-reconciliation.md` |
| R12 | Loans and financing | founder-brief-2026-12-14 | approved with modifications | none | L02 | `r12-loans-and-financing.md` |
| R13 | Fixed assets | founder-brief-2026-12-14 | approved with modifications | capitalize_from, useful_life_over_years | L02, L10, L11, L13, L14 | `r13-fixed-assets.md` |
| R14 | Sales tax treatment | founder-brief-2026-12-14 | approved with modifications | none | L04, L05, L06 | `r14-sales-tax-treatment.md` |
| R15 | Payroll | founder-brief-2026-12-14 | approved with modifications | none | L08, L09, L02 | `r15-payroll.md` |
| R16 | Accruals and prepayments | founder-brief-2026-12-14 | approved with modifications | prepayment_from | L02 | `r16-accruals-and-prepayments.md` |
| R17 | Foreign currency transactions | founder-brief-2026-12-14 | approved with modifications | none | L14, L03 | `r17-foreign-currency-transactions.md` |
| R18 | Closed-period corrections | founder-brief-2026-12-14 | approved in principle | restatement_needs_partner, materiality_max | L01, L10, L11, L12, L13, L14 | `r18-closed-period-corrections.md` |
| R19 | Large and unusual transactions | founder-brief-2026-12-14 | approved in principle | individual_review_above, enhanced_review_from, unusual_times_average, supplier_history_months, supplier_spike | none | `r19-large-and-unusual-transactions.md` |
| R20 | Unresolved transactions | founder-brief-2026-12-14 | approved with modifications | suspense_days, suspense_at_close, material_open_at_close, minor_exceptions_max, minor_exception_up_to, minor_total_up_to, minor_total_percent, materiality_revenue_percent, materiality_profit_percent, materiality_max, materiality_no_profit | none | `r20-unresolved-transactions.md` |
| R21 | Double-entry accounting | founder-brief-2026-12-14 | approved in principle | none | none | `r21-double-entry-accounting.md` |
| R22 | Opening balances | founder-brief-2026-12-14 | approved with modifications | none | none | `r22-opening-balances.md` |
| R23 | Bank reconciliation | founder-brief-2026-12-14 | approved in principle | bank_difference | none | `r23-bank-reconciliation.md` |
| R24 | Completeness of records | founder-brief-2026-12-14 | approved in principle | none | none | `r24-completeness-of-records.md` |
| R25 | Inventory accounting | founder-brief-2026-12-14 | approved with modifications | margin_anomaly_points | L11, L13, L14 | `r25-inventory-accounting.md` |
| R26 | Accounts receivable | founder-brief-2026-12-14 | approved in principle | none | L02 | `r26-accounts-receivable.md` |
| R27 | Accounts payable | founder-brief-2026-12-14 | approved in principle | none | none | `r27-accounts-payable.md` |
| R28 | Depreciation | founder-brief-2026-12-14 | approved with modifications | none | L02, L11, L14 | `r28-depreciation.md` |
| R29 | Cash control | founder-brief-2026-12-14 | approved with modifications | till_variance_max | L02 | `r29-cash-control.md` |
| R30 | Withholding taxes | founder-brief-2026-12-14 | approved with modifications | none | L02 | `r30-withholding-taxes.md` |
| R31 | Supporting evidence | founder-brief-2026-12-14 | approved in principle | receipt_above, receipt_chase_from, sampling_up_to, sampling_min_percent, sampling_min_count, enhanced_sampling_percent | none | `r31-supporting-evidence.md` |
| R32 | Audit trail | founder-brief-2026-12-14 | approved in principle | keep_records_years | L01, L02, L03 | `r32-audit-trail.md` |
| R33 | Separation of duties | founder-brief-2026-12-14 | approved in principle | close_by_working_day, review_minutes_per_100 | none | `r33-separation-of-duties.md` |
| R34 | Data confidentiality | founder-brief-2026-12-14 | approved in principle | none | none | `r34-data-confidentiality.md` |
| R35 | Business data separation | founder-brief-2026-12-14 | approved in principle | none | none | `r35-business-data-separation.md` |
| R36 | Customer advances | founder-brief-2026-12-14 | approved in principle | none | none | `r36-customer-advances.md` |
| R37 | Supplier advances | founder-brief-2026-12-14 | approved in principle | none | none | `r37-supplier-advances.md` |
| R38 | Accrued liabilities | founder-brief-2026-12-14 | approved in principle | prepayment_from | none | `r38-accrued-liabilities.md` |
| R39 | Duplicate statement imports | founder-brief-2026-12-14 | approved in principle | none | none | `r39-duplicate-statement-imports.md` |
| R40 | Authorized corrections | founder-brief-2026-12-14 | approved in principle | none | none | `r40-authorized-corrections.md` |
| R41 | Petty cash and cash-in-transit | founder-brief-2026-12-14 | decided in the later clarification | till_variance_max, till_variance_percent | none | `r41-petty-cash-and-cash-in-transit.md` |
| R42 | Wastage, spoilage and shrinkage | founder-brief-2026-12-14 | decided in the later clarification | none | L14 | `r42-wastage-spoilage-and-shrinkage.md` |
| R43 | Cash payment tax-disallowance alerts | founder-brief-2026-12-14 | decided in the later clarification | cash_tax_head_total, cash_tax_single | L02 | `r43-cash-payment-tax-disallowance-alerts.md` |
| R44 | Active Taxpayer List and tax status | founder-brief-2026-12-14 | decided in the later clarification | none | L02, L04 | `r44-active-taxpayer-list-and-tax-status.md` |
