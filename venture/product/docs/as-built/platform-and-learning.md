# Platform policy and learning rules, as built

The founder's decisions are in `docs/platform-policy.md` (step 29) and `docs/learning-rules.md` (step 43). This says what the code does today.

## Workers (`src/platform/registry.ts`)

| Worker | Its job | May run | May see |
| --- | --- | --- | --- |
| `bookkeeper` | Talks to a member, records what they say, answers from the books | The close | Customer financial, personal |
| `ai-app` | A customer's own AI app. We run no model | The close | Customer financial, personal |
| `closer` | Closes a month by rules, no model | The close | Customer financial |
| `learner` | Drafts lessons from finished work | Learning | Customer financial |
| `support` (ours) | Sorts customers' messages by urgency, and tells you at once when it is urgent | Nothing | Personal |
| `office` (ours) | Writes your weekly brief from counts, with no model | Nothing | Counts only |

## Which model sees what (`src/router/models.ts`)

| Data | Models allowed | Note |
| --- | --- | --- |
| Customer financial, personal, public, synthetic | Claude Sonnet 5.5 (main), Claude Haiku 5.5 (small) | Haiku answers a chat first, and Sonnet finishes it when Haiku can't be reached. A model that isn't allowed this data is never used, not even then |

Conversations, drafting a lesson and sorting messages use the small model. A message with a photo and the judge use the main one, and the judge must be a different model from the writer. An open-weight model isn't allowed anything until you add it, with its provider's data terms, after the trial in `venture/docs/model-trial.md`.

API keys: an owner makes them, as viewer or reviewer, for up to a year, 120 requests a minute. A key never approves. Events a customer may subscribe to are in `WEBHOOK_EVENTS`, `src/api/webhooks.ts`.

## Learning (`RULES` in `src/learning/learning.ts`)

1. Finished work is kept with personal data masked, and whether a person accepted or corrected it. Work nobody judged teaches nothing.
2. Once a week, a company with at least 3 new corrections gets up to 5 draft lessons from the last 8 weeks. After 3 weeks with no useful lesson it stops until something changes.
3. A gate tests each draft on examples kept aside (about a third). It must help and make nothing worse.
4. **An owner approves.** Nothing is learned without it.
5. A new set of lessons is tried on 10% of work first. After 20 judged pieces it is kept or rolled back, by how many were accepted.
6. Lessons stay inside the company they came from. Nothing becomes shared knowledge unless the expert approves a de-identified rule in `ksor/`.
7. It stops at $1 of model cost a month for each company.

A lesson can never change who may approve, which company is which, or what the rules say. Those are code.
