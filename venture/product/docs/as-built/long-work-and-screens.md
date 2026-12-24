# Screens and long work, as built

The founder's decisions are in `docs/screens.md` (step 22), `docs/long-work.md` (step 23) and `docs/parts.md` (step 38). This says what the code does today.

## Two screens

| Tool | When | What the person can do | What the model sees |
| --- | --- | --- | --- |
| `review_month` | Several things are open for one month | Answer questions, read the reason for each, approve or reject. A half-finished review is kept, and opens again on another device | The same list as text |
| `show_dashboard` | A question is better seen than read | Look, and open the review | Which parts are shown and their figures |

The screen calls the same tools as the person, with the same checks. Approving from it opens our own page. It loads nothing from the internet, and every screen has a text version for apps that can't show it.

**The approved parts** of a dashboard: `figure`, `comparison`, `trend`, `status_board`, `action_list`. The model picks one to five and a question for each from a fixed list. It never sends a number. The server fetches every value as the signed-in person.

## The monthly close in a chat

A close takes days, because it waits for people.

| | An app that follows MCP Tasks | One that doesn't |
| --- | --- | --- |
| Start | A task, at once | A job ID |
| Watch | `tasks/get` | `job_status` |
| Stop | `tasks/cancel`, after a confirmation | On our site |
| Hear about it | MCP Events, by asking what is new: `close.waiting_for_you`, `close.ready_to_approve`, `close.report_ready` | Email |

The task's ID only works with the company it belongs to. Starting the same month twice gives the same task.

**Confirmations.** An AI app can't approve anything. `answer_request` with "approve" gives a link to our own page, where the person signs in, sees the exact request, and gives a code from their phone for it. The code works once, for that action, for five minutes. Rejecting and stopping may be confirmed in the app's own dialog. That answer is sealed to the company, person, app and exact request, for ten minutes. If the app has no dialog, our page is used for those too.
