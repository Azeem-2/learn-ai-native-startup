# The tools, as built

`npm run build:openapi` makes this from the code. **Your own `docs/mcp-tools.md` (step 21) is still yours to write**, and may say these are the wrong tools.

| Tool | What it does | Takes | Lowest role | Effect | Where |
| --- | --- | --- | --- | --- | --- |
| `list_accounts` | Lists this company's accounts (its categories), with each one's code. | none | viewer | reads | worker, AI apps, API `GET /accounts` |
| `list_transactions` | Lists one month: the entries in the books and the bank lines that have no entry yet. | period, only | viewer | reads | worker, AI apps, API `GET /transactions` |
| `suggest_category` | Gives the category the accountant's approved rules set for a supplier or customer, and names the rule. | counterparty, amount | viewer | reads | worker, AI apps |
| `search_rules` | Finds what the accountant's approved rules say about a question, with the document and version to cite. | question | viewer | reads | worker, AI apps, API `GET /rules/search` |
| `search_documents` | Finds passages in the documents this company added, such as contracts and policies. | question | viewer | reads | worker, AI apps, API `GET /documents/search` |
| `ask_books` | Answers a question about money from the books: spending, income, profit or the change in cash, for a time range, in total or grouped. | measure, from, to, account, counterparty, group_by | viewer | reads | worker, AI apps, API `GET /books` |
| `compare_months` | Explains why spending, income or profit changed between two months: what changed in each account, by how much, and which suppliers or customers caused it. | measure, period, compared_with | viewer | reads | worker, AI apps, API `GET /books/compare` |
| `ask_owner` | Saves a question for the owner when you can't tell something, such as what a bank line was for. | period, question, bank_line_id | reviewer | writes | worker, AI apps |
| `list_questions` | Lists the questions for the owner that have no answer yet, for one month. | period | viewer | reads | worker, AI apps, API `GET /questions` |
| `answer_question` | Saves the answer a person just gave to an open question, with the account it belongs to. | question_id, answer, account | reviewer | writes | worker, AI apps, API `POST /questions/{question_id}/answer` |
| `post_entries` | Records one balanced entry in the books. | entry | reviewer | writes | worker, AI apps, API `POST /entries` |
| `match_bank_line` | Links a bank line to an entry already in the books, when both are the same money. | bank_line_id, entry_id | reviewer | writes | worker, AI apps |
| `record_expense` | Records an expense a person tells you about, with or without a receipt. | receipt_id, supplier, date, total, currency, tax, note | reviewer | writes | worker, AI apps, API `POST /expenses` |
| `request_approval` | Sends a waiting request to the company's reviewer as a signed link that expires. | request_id | reviewer | writes | worker |
| `list_requests` | Lists what is waiting for a reviewer, with the reasons. | period | viewer | reads | worker, AI apps, API `GET /requests` |
| `start_close` | Starts closing one month: it matches bank lines, posts what the rules allow, asks about the rest and waits for the reviewer's sign-off. | period | reviewer | writes | worker, AI apps, API `POST /closes` |
| `close_status` | Says in words where one month's close stands, from its case file: what is done, what it waits for, and who said what. | period | viewer | reads | worker, AI apps, API `GET /closes/{period}` |
| `review_month` | Opens the review of one month: every open question with a suggested account and the reason, and every request waiting for a reviewer. | period | viewer | reads, opens a screen | AI apps |
| `show_dashboard` | Builds a small screen about one month from approved parts: a figure, a comparison, a six-month trend, the state of the close, or a list of what waits. | period, parts | viewer | reads, opens a screen | AI apps |
| `receipt_upload_link` | Gives the person a link to add a receipt photo or PDF, when this app can't pass the file to you. | none | reviewer | reads | AI apps |
| `list_receipts` | Lists receipts that were added but have no entry in the books yet, newest first, with the receipt_id that record_expense needs. | none | reviewer | reads | AI apps |

Only in the MCP server: `answer_request` (reviewer, writes, always asks the person to confirm outside the model), and `job_status` for apps that can't follow a task. Receipts are sent on a page of ours, never through the chat.

No tool takes a company, a user or a role. Nothing deletes. A write needs the `books:write` scope as well as the role.
