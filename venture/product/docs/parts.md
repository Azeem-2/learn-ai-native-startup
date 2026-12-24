# The dashboard

> **Where this comes from.** "My decisions" is copied from the founder's decision document of 2026-12-14. Claude tidied only its layout. The rest is Claude's, from the code. The academy asks for the founder to choose the parts from real customers' requests. **There are none yet, so this is a first guess**, so the founder reads this, changes what isn't theirs, and confirms it before step 38.

## My decisions

The dashboard shows figures from authorized, checked records, and says clearly which are draft and which are reviewed.

| On it | Example, made up (Demo Bakery, November 2026) |
| --- | --- |
| Revenue, expenses, profit and margin | PKR 650,000, 480,000, 170,000 and 26.2% |
| Revenue and expenses by month | August to November |
| Expenses by kind | Delivery, ingredients, packaging, payroll, rent, utilities, other |
| Reconciliation | Complete, with no important exception open |

It never shows another company's data, staff information the person may not see, a key, a figure with no source, or an invented forecast.

## What is built

| I want | The part, and its data |
| --- | --- |
| Revenue, expenses, profit | `figure`: income, spending, profit |
| By month | `trend`: six months |
| By kind | `comparison`: spending by account or supplier, income by account or customer |
| Reconciliation | `status_board`: where the close stands |
| What is open | `action_list`: questions and requests |
| Margin | **Not built.** A percentage needs a decision on rounding and on a month with no income |
| "Draft" or "Reviewed" on every figure | The state of the close says whether the month is closed. The figures themselves carry no label |

The AI picks the parts and never sends a number. The server reads each one as the signed-in person.
