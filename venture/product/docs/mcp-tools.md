# The MCP tools

> **Where this comes from.** "My decisions" is copied from the founder's decision document of 2026-12-14. Claude tidied only its layout. The rest is Claude's, from the code. The academy asks for the founder to design the tools on paper, so the founder reads this, changes what isn't theirs, and confirms it before Defence 3.

## My decisions

| Tool I named | Its purpose | Who may |
| --- | --- | --- |
| `get_company_context` | Say which company this is | Read |
| `get_close_status` | How the monthly close is going | Read |
| `get_financial_summary` | Approved financial information | Read |
| `list_transactions` | Transactions this person may see | Read |
| `list_exceptions` | What isn't resolved | Read |
| `get_transaction_evidence` | Supporting evidence this person may see | Restricted read |
| `suggest_classification` | Propose a category | Restricted write |
| `submit_clarification` | Record an owner's explanation | Authorized write |
| `request_adjustment` | Ask for a correction | Needs approval |
| `request_close` | Start a close | Needs approval |

An AI app never gets free access to the database, a key, or another company's information. Posting and final sign-off stay protected on the server.

## The same jobs in the product

The tools were built and tested before this list. **The names stay,** because changing a tool's name or description means every AI test must run again, and the jobs are the same.

| I named | The product has | Different? |
| --- | --- | --- |
| `get_company_context` | No tool. Every answer names the company | An app can't forget to ask |
| `get_close_status` | `close_status`, `job_status` | |
| `get_financial_summary` | `ask_books`, `compare_months`, `show_dashboard` | Figures come from the books, with their date. They aren't only approved ones: `close_status` says whether a month is closed |
| `list_transactions` | `list_transactions` | |
| `list_exceptions` | `list_questions`, `list_requests`, `review_month` | |
| `get_transaction_evidence` | `search_documents`, `list_receipts` | **The receipt picture is shown only on our own page**, to the reviewer. An app can't fetch it |
| `suggest_classification` | `suggest_category` | Reads only: it gives what an approved rule says, or nothing |
| `submit_clarification` | `answer_question` | |
| `request_adjustment` | `post_entries`, `record_expense`, `match_bank_line` | Each waits for a reviewer until a rule allows more |
| `request_close` | `start_close` | Starting needs no approval, because it changes nothing final. **The sign-off does** |

The full list, with inputs and roles: `as-built/tools.md`.
