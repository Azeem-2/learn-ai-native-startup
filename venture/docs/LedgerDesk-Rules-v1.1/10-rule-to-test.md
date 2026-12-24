# Which tests prove each rule

> **Draft. The accountant hasn't approved any of this.** It is made from the founder's summary of the accountant's answers (`provenance.md`). Made by `product/scripts/build-rules-package.ts`: change the source, not this file.

Every rule has at least one test of the right treatment and one that stops a wrong one. The tests use made-up books. They prove that the product does what the draft says. They don't prove that the draft is right: that is the accountant's decision.

"Case P07" is in `12-professional-cases.json` and "case D21" is in `13-development-cases.json`, and both run from `product/test/accounting/cases.test.ts`. The other names are files in `product/test/accounting/`.

| Rule | Title | The right treatment is tested in | A wrong one is stopped in | Where the product enforces it |
| --- | --- | --- | --- | --- |
| R01 | Bank transaction allocation | case D21, authority | case D21 | The door (`post_entry`); The database: an entry must balance; The close: a line with no entry stops it |
| R02 | Duplicate transaction prevention | case P02, case D02, case D23, case D45, case D46 | case P02, case D02, case D23, case D45, case D46, imports | The door (`post_entry`, same day and near days); The import: one bank ID is stored once |
| R03 | Ambiguous transaction matching | case P10, case P17, case D02 | case P10, case P17, case D02 | The door (`match_bank_line`); The close: several that fit become a question |
| R04 | Supplier-based classification | case P05, case D18 | case P05, case D18 | The door (`post_entry`) |
| R05 | General retailer purchases | case D38 | case D38 | The door (`post_entry`) |
| R06 | Personal spending | case P03, case P07, case P12, case D01, case D04, case D27, case D38, case D44 and 3 more | case P03, case P07, case P12, case D01, case D04, case D27, case D38, case D44 and 3 more | The door (`post_entry`); The chart: a company has no drawings account |
| R07 | Business expenses paid personally | case D05 | case D05 | The door (`post_entry`) |
| R08 | Supplier refunds | case D11, case D29, case D52, case D58 | case D11, case D29, case D52, case D58 | The door (`post_entry`) |
| R09 | Internal bank transfers | case P15, case D06, case D28, case D42 | case P15, case D06, case D28, case D42 | The door (`post_entry`); The report: what is left on 1090 is shown |
| R10 | Card sales and merchant fees | case P04, case P12, case P15, case D03, case D30, case D56, case D57, sums | case P04, case P12, case P15, case D03, case D30, case D56, case D57, security and 1 more | The door (`post_entry`); The close: control 4, worked out from the figures |
| R11 | Cash sales reconciliation | case P01, case D16, case D43, sums | case P01, case D16, case D43 | The door (`post_entry`, cash accounts); The close: control 5, worked out from the figures |
| R12 | Loans and financing | case P09, case D07, case D08, case D53 | case P09, case D07, case D08, case D53 | The door (`post_entry`) |
| R13 | Fixed assets | case P09, case D09, case D13, case D31, case D32, case D44, case D53 | case P09, case D09, case D13, case D31, case D32, case D44, case D53 | The door (`post_entry`) |
| R14 | Sales tax treatment | case P08, case P13, case D20, case D59 | case P08, case P13, case D20, case D59 | The door (`post_entry`, tax accounts); The report: warnings only |
| R15 | Payroll | case P14, case D35, case D54, sums | case P14, case D35, case D54, sums | The door (`post_entry`); Access: payroll accounts are hidden from viewers, and from reviewers with no written authority; The close: control 10 |
| R16 | Accruals and prepayments | case P16, case D10, case D34, case D55, sums | case P16, case D10, case D34, case D55, sums | The door (`post_entry`) |
| R17 | Foreign currency transactions | case P20, case D36, sums | case P20, case D36, security, sums | The door (`post_entry`) |
| R18 | Closed-period corrections | case P10, case P18, case D19, case D58, closing | case P10, case P18, case D19, case D58, closing, security | The database: no entry in a closed month; The door (`reopen_period`); The report keeps every version |
| R19 | Large and unusual transactions | case P05, case P07, case D18, authority | case P05, case P07, case D18, authority | The door (`post_entry`); Approval: an alternate is refused |
| R20 | Unresolved transactions | closing, sums | authority, closing, sums | The door (`post_entry`, `close_period`); The close: controls 14 to 16 |
| R21 | Double-entry accounting | case D21, case D40, closing, security | case D21, case D40, security | The door (`post_entry`); The database: a trigger on every entry |
| R22 | Opening balances | case D40, closing | case D40, closing | The close: control 1; The door (`post_entry`, owner accounts) |
| R23 | Bank reconciliation | case P10, case D24, closing, sums | case P10, case D24, closing, sums | The close: control 3 |
| R24 | Completeness of records | closing | closing, security | The import: the running balance must add up; The close: control 2 |
| R25 | Inventory accounting | case P11, case D17, case D26, case D28, sums | case P11, case D17, case D26, case D28, closing, sums | The close: control 11, worked out from the figures |
| R26 | Accounts receivable | case P17, case D15, case D24, case D39, case D46, case D51, sums | case P17, case D15, case D24, case D39, case D46, case D51 | The report: ages by customer; The door (`post_entry`, write-off account) |
| R27 | Accounts payable | case P02, case P10, case D14, case D21, case D22, case D23, case D29, case D41 and 2 more | case P02, case P10, case D14, case D21, case D22, case D23, case D29, case D41 and 2 more | The report: ages by supplier; The door (`post_entry`, an open bill for the same supplier) |
| R28 | Depreciation | sums | sums | The door (`post_entry`, asset accounts) |
| R29 | Cash control | case P01, case P06, case D43 | case P01, case P06, case D43, closing | The door (`post_entry`); The close: control 5 |
| R30 | Withholding taxes | case D39, case D59 | case D39, case D59 | The door (`post_entry`, tax accounts) |
| R31 | Supporting evidence | case D47, authority, sums | case D47, authority, closing, security, sums | The door (`post_entry`); The close: control 7 |
| R32 | Audit trail | security | security | The door: `door_records`; The database: no right to change or delete |
| R33 | Separation of duties | authority, closing | authority, closing, security | Approval: only a person with a current, written authority; The database: a month can't be locked without such an approval |
| R34 | Data confidentiality | case P01 | case P01, closing, security | Access: confidential exceptions; The logs: IDs, never contents |
| R35 | Business data separation | case P12, case D60, security | case P12, case D60, security | The database: a wall on every table; The cross-tenant tests |
| R36 | Customer advances | case P19, case D12, case D46 | case P19, case D12, case D46 | The door (`post_entry`) |
| R37 | Supplier advances | case P02, case P16, case D13, case D34, case D45, case D49 | case P02, case P16, case D13, case D34, case D45, case D49 | The door (`post_entry`) |
| R38 | Accrued liabilities | case P18, case D33, case D55 | case P18, case D33, case D55 | The door (`post_entry`, 2200) |
| R39 | Duplicate statement imports | case D37, imports | case D37, imports, security | The import: file hash and history; The database: one line for each bank ID |
| R40 | Authorized corrections | case D23 | case D23 | The door (`post_entry`); The database: no right to change an entry |
| R41 | Petty cash and cash-in-transit | case P01, case D16, case D42, case D43 | case P01, case D16, case D42, case D43 | The door (`post_entry`, cash accounts); The close: control 5 |
| R42 | Wastage, spoilage and shrinkage | case P11, case D25, case D26, case D27, case D47, case D50 | case P11, case D25, case D26, case D27, case D47, case D50 | The door (`post_entry`, stock-loss accounts); The close: control 11 |
| R43 | Cash payment tax-disallowance alerts | case P06, sums | case P06, sums | The report: a warning, with no amount of tax |
| R44 | Active Taxpayer List and tax status | case P13, closing | case P13, closing | The close: control 12 says that nobody recorded a check; There is no automatic lookup yet |
