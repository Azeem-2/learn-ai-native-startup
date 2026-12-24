# What stops without you

> **Draft by Claude, not validated.** No customer, interview or measurement stands behind it. The founder changes it, decides and signs it.
> Made from what the product needs, not from your real days. Correct it with `founder-audit.md`.

| What waits for you | How often (guess) | If you are away for a week | Fix |
| --- | --- | --- | --- |
| **Urgent messages** | Rarely | A customer waits. **The worst one** | A second person gets the same email |
| **An outside action with an unknown outcome** | Rarely | Someone's books stay open | The helper follows the runbook |
| **The expert's sign-off**, if you are also the reviewer | Every close | No month closes | Two reviewers |
| Turning on a customer's plan | Each new customer | They wait | The partner can do it |
| Deploys | Weekly | Nothing new. That's fine | Don't deploy that week |
| Sorting messages | Daily | Nothing: the support worker does it | Done |
| Who renews, who went quiet | Weekly | Nothing: it is in the weekly brief | Done |

## Our own two workers

Both are in `product/src/platform/registry.ts` and tested in `product/test/workers/office.test.ts`.

| | Support | Office |
| --- | --- | --- |
| Does alone | Sorts each message by how fast a person must answer | Writes the Monday brief |
| Never | Answers a customer, changes books, lowers the urgency a rule gave | Names a customer, uses a model |
| Tells a person | The founder, at once, when it is urgent | The founder, every Monday |

**Missing:** both tell one address only. Add a second before your week away.

Your own version of the role contracts goes in `product/docs/internal-workers.md`. Step 46 asks you to write it.
