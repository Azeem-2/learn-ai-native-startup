# Where personal data goes

Claude listed the flows from the code. **The choices are the founder's, from 2026-12-14.** A lawyer checks them before real data. The actions are in `ACTIONS` in `src/privacy/privacy.ts`.

| Flow | Personal data it can carry | The founder's choice | What the code does |
| --- | --- | --- | --- |
| A chat message to the model | Names, phone numbers, whatever a person types | **Changed:** as little as possible, the rest hidden | Emails, phones, cards, account numbers and keys are hidden. **Names stay:** "who was this paid to?" needs them |
| A receipt photo to the model | Names and card digits | **Changed:** hide what we can, and only approved providers | **The photo itself can't be changed by anything we have.** It goes only to a model on the list for this kind of data. We keep no card number from it |
| Corrections, for learning | Names | Keep: hidden, or thrown away | Hidden. Not kept at all if the filter is down |
| Examples for the weekly learning job | The same, already hidden | Keep: hidden or made up | Hidden |
| Documents, for search | Names in contracts and letters | Keep: hidden in the search copy | Hidden. The original stays in our file store |
| Test questions for the AI | Anything pasted from real work | Keep: refused | Refused |
| Our logs | An error message could carry some | **Changed:** clean the errors | IDs, results and times. An error loses everything in quotes and anything that looks personal (`src/core/log.ts`) |
| AI Gateway's own copies | Full messages | Keep: none | Off: `collectLog: false` |
| WhatsApp | The sender's number and message | **Changed:** keep as little as possible | The chat is forgotten after 30 days without a message. What was recorded in the books stays there. The number isn't logged. **Meta keeps its own copy** |
| Answers to a customer's own AI app | Whatever that person may see | Keep: checked on our server | By company and role, on each call |
| Messages to a customer's own programs | IDs, the month and the state | Keep: IDs only | IDs only |
| Approval emails and reminders | The reviewer's address | Keep: a link, with no details | A link, with no amounts or names |
| Turning a hidden name back | Names | Keep: encrypted, for 24 hours | The same. A daily job deletes older ones |

**What the filter is worth:** `privacy-filter-eval.md`. It found 79% of the personal details in 101 made-up ones, and missed every name written in Arabic script. It lowers risk. It doesn't make data anonymous, and we never say it does.

**What is hidden in a chat is found by its shape,** with no AI: an email, a long number, a card. A detail in another shape gets through.
